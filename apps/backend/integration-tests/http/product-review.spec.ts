import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  deleteProductsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { PRODUCT_REVIEW_MODULE } from "../../src/modules/product-review"
import type ProductReviewModuleService from "../../src/modules/product-review/service"
import { CATALOG_MODULE } from "../../src/modules/catalog"
import type CatalogModuleService from "../../src/modules/catalog/service"
import { OPERATIONS_MODULE } from "../../src/modules/operations"
import type OperationsModuleService from "../../src/modules/operations/service"
import { createMedusaRelatedProductsQueryAdapter } from "../../src/lib/catalog/related-products-query"
import { moderateReviewWorkflow } from "../../src/workflows/product-review/moderate-review"
import { replyToReviewWorkflow } from "../../src/workflows/product-review/reply-to-review"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    const createStoreAccess = async (suffix: string) => {
      const container = getContainer()
      const {
        result: [salesChannel],
      } = await createSalesChannelsWorkflow(container).run({
        input: {
          salesChannelsData: [{ name: `Review channel ${suffix}` }],
        },
      })
      const {
        result: [apiKey],
      } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [
            {
              title: `Review key ${suffix}`,
              type: "publishable",
              created_by: "",
            },
          ],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: apiKey.id, add: [salesChannel.id] },
      })
      return {
        headers: { "x-publishable-api-key": apiKey.token },
        salesChannelId: salesChannel.id,
      }
    }

    const createReview = async (suffix: string) => {
      const service =
        getContainer().resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
      return service.createPendingReview({
        display_name: `Shopper ${suffix}`,
        text: `Review text ${suffix}`,
        verification:
          suffix === "approved" ? "verified_purchase" : "unverified",
        submitted_at: new Date(`2026-09-14T10:0${suffix.length}:00.000Z`),
      })
    }

    describe("product review API and workflows", () => {
      it("audits admin moderation and one reply, then exposes only approved public fields", async () => {
        const container = getContainer()
        const productService = container.resolve(Modules.PRODUCT)
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        const operationsService =
          container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
        const product = await productService.createProducts({
          title: "Published review product",
          handle: "published-review-product",
          status: "published",
        })
        const approved = await createReview("approved")
        const pending = await createReview("pending")
        const rejected = await createReview("rejected")

        for (const review of [approved, pending, rejected]) {
          await link.create({
            [PRODUCT_REVIEW_MODULE]: { product_review_id: review.id },
            [Modules.PRODUCT]: { product_id: product.id },
          })
        }

        const { result: approvedResult } = await moderateReviewWorkflow(
          container,
        ).run({
          input: {
            review_id: approved.id,
            decision: "approved",
            expected_revision: 0,
            rejection_reason: null,
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T11:00:00.000Z"),
            audit_event: {
              action: "catalog.review.approve",
              target_type: "product_review",
              target_id: approved.id,
            },
          },
        })
        await moderateReviewWorkflow(container).run({
          input: {
            review_id: rejected.id,
            decision: "rejected",
            expected_revision: 0,
            rejection_reason: "Unsupported product claim",
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T11:01:00.000Z"),
            audit_event: {
              action: "catalog.review.reject",
              target_type: "product_review",
              target_id: rejected.id,
            },
          },
        })
        const { result: replyResult } = await replyToReviewWorkflow(
          container,
        ).run({
          input: {
            review_id: approved.id,
            expected_revision: approvedResult.revision,
            text: "Thank you for sharing your experience.",
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T11:02:00.000Z"),
            audit_event: {
              action: "catalog.review.reply",
              target_type: "product_review",
              target_id: approved.id,
            },
          },
        })

        expect(approvedResult.auditEventId).toEqual(expect.any(String))
        expect(replyResult.auditEventId).toEqual(expect.any(String))
        expect(
          await operationsService.listAuditEvents(
            { target_type: "product_review", target_id: approved.id },
            { order: { occurred_at: "ASC" } },
          ),
        ).toEqual([
          expect.objectContaining({
            action: "catalog.review.approve",
            actor_id: "user_moderator",
          }),
          expect.objectContaining({
            action: "catalog.review.reply",
            actor_id: "user_moderator",
          }),
        ])

        const storeAccess = await createStoreAccess("read")
        await link.create({
          [Modules.PRODUCT]: { product_id: product.id },
          [Modules.SALES_CHANNEL]: {
            sales_channel_id: storeAccess.salesChannelId,
          },
        })
        const response = await api.get(`/store/products/${product.id}/reviews`, {
          headers: storeAccess.headers,
        })
        expect(response.status).toBe(200)
        expect(response.data).toEqual({
          reviews: [
            {
              id: approved.id,
              displayName: "Shopper approved",
              text: "Review text approved",
              createdAt: "2026-09-14T10:08:00.000Z",
              verification: "verified_purchase",
              officialReply: {
                text: "Thank you for sharing your experience.",
                createdAt: "2026-09-14T11:02:00.000Z",
              },
            },
          ],
        })
        expect(JSON.stringify(response.data)).not.toMatch(
          /moderated|rejection_reason|replied_by/u,
        )

        const unrelatedStoreAccess = await createStoreAccess("other-channel")
        const crossChannelResponse = await api
          .get(`/store/products/${product.id}/reviews`, {
            headers: unrelatedStoreAccess.headers,
          })
          .catch((error: any) => error.response)
        expect(crossChannelResponse.status).toBe(404)

        await deleteProductsWorkflow(container).run({
          input: { ids: [product.id] },
        })
        const reviewService =
          container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
        expect(
          await reviewService.listProductReviews({ id: approved.id }),
        ).toEqual([])
        expect(
          await reviewService.listReviewReplies({ id: replyResult.replyId }),
        ).toEqual([])
      })

      it("rejects unauthenticated admin mutations and has no public submission endpoint", async () => {
        const requests = [
          api.post("/admin/product-reviews/review_missing/approve", {
            expectedRevision: 0,
          }),
          api.post("/admin/product-reviews/review_missing/reject", {
            expectedRevision: 0,
            rejectionReason: "Invalid",
          }),
          api.post("/admin/product-reviews/review_missing/reply", {
            expectedRevision: 1,
            text: "Official reply",
          }),
        ]
        const responses = await Promise.all(
          requests.map((request) => request.catch((error: any) => error.response)),
        )
        expect(responses.map((response) => response.status)).toEqual([401, 401, 401])

        const publicSubmission = await api
          .post(
            "/store/products/prod_missing/reviews",
            {
              displayName: "Anonymous",
              text: "This must not be accepted",
            },
            { headers: (await createStoreAccess("no-write")).headers },
          )
          .catch((error: any) => error.response)
        expect([404, 405]).toContain(publicSubmission.status)
      })

      it("serializes simultaneous moderation decisions for the same revision", async () => {
        const container = getContainer()
        const reviewService =
          container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
        const operationsService =
          container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
        const review = await createReview("race")
        const request = (decision: "approved" | "rejected") =>
          moderateReviewWorkflow(container).run({
            throwOnError: false,
            input: {
              review_id: review.id,
              decision,
              expected_revision: 0,
              rejection_reason:
                decision === "rejected" ? "Concurrent rejection" : null,
              actor_id: `user_${decision}`,
              occurred_at: new Date("2026-09-14T11:30:00.000Z"),
              audit_event: {
                action: `catalog.review.${
                  decision === "approved" ? "approve" : "reject"
                }`,
                target_type: "product_review",
                target_id: review.id,
              },
            },
          })

        const outcomes = await Promise.all([
          request("approved"),
          request("rejected"),
        ])
        const stored = await reviewService.retrieveProductReview(review.id)
        const audits = await operationsService.listAuditEvents({
          target_type: "product_review",
          target_id: review.id,
        })

        expect(
          outcomes.filter((outcome) => outcome.errors.length === 0),
        ).toHaveLength(1)
        expect(
          outcomes.filter((outcome) => outcome.errors.length > 0),
        ).toHaveLength(1)
        expect(stored.revision).toBe(1)
        expect(["approved", "rejected"]).toContain(stored.state)
        expect(audits).toHaveLength(1)
      })

      it("queries real product/profile links for deterministic related products", async () => {
        const container = getContainer()
        const productService = container.resolve(Modules.PRODUCT)
        const catalogService =
          container.resolve<CatalogModuleService>(CATALOG_MODULE)
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        const storeAccess = await createStoreAccess("related")
        const brandA = await catalogService.createBrands({
          name: "Brand A",
          handle: "related-brand-a",
          rank: 0,
          is_active: true,
        })
        const brandB = await catalogService.createBrands({
          name: "Brand B",
          handle: "related-brand-b",
          rank: 0,
          is_active: true,
        })
        const brandC = await catalogService.createBrands({
          name: "Brand C",
          handle: "related-brand-c",
          rank: 0,
          is_active: true,
        })
        const purpose = await catalogService.createConcerns({
          name: "Dryness",
          handle: "related-dryness",
          rank: 0,
          is_active: true,
        })

        const createCandidate = async (input: {
          suffix: string
          brandId: string
          hasPurpose: boolean
          isFeatured: boolean
          isAvailable: boolean
          isInSalesChannel?: boolean
        }) => {
          const product = await productService.createProducts({
            title: `Related ${input.suffix}`,
            handle: `related-${input.suffix}`,
            status: "published",
          })
          await productService.createProductVariants({
            product_id: product.id,
            title: "Default",
            sku: `RELATED-${input.suffix.toUpperCase()}`,
            manage_inventory: !input.isAvailable,
          })
          const profile = await catalogService.createProductProfiles({
            brand_id: input.brandId,
            factual_review_state: "reviewed",
            is_featured: input.isFeatured,
          })
          if (input.hasPurpose) {
            await catalogService.createProductConcerns({
              product_profile_id: profile.id,
              concern_id: purpose.id,
              rank: 0,
            })
          }
          await link.create({
            [CATALOG_MODULE]: { product_profile_id: profile.id },
            [Modules.PRODUCT]: { product_id: product.id },
          })
          if (input.isInSalesChannel !== false) {
            await link.create({
              [Modules.PRODUCT]: { product_id: product.id },
              [Modules.SALES_CHANNEL]: {
                sales_channel_id: storeAccess.salesChannelId,
              },
            })
          }
          return product
        }

        const current = await createCandidate({
          suffix: "current",
          brandId: brandA.id,
          hasPurpose: true,
          isFeatured: false,
          isAvailable: true,
        })
        const purposeFirst = await createCandidate({
          suffix: "purpose-first",
          brandId: brandB.id,
          hasPurpose: true,
          isFeatured: true,
          isAvailable: true,
        })
        const purposeSecond = await createCandidate({
          suffix: "purpose-second",
          brandId: brandC.id,
          hasPurpose: true,
          isFeatured: false,
          isAvailable: true,
        })
        const sameBrand = await createCandidate({
          suffix: "same-brand",
          brandId: brandA.id,
          hasPurpose: false,
          isFeatured: false,
          isAvailable: true,
        })
        await createCandidate({
          suffix: "hidden-other-channel",
          brandId: brandA.id,
          hasPurpose: false,
          isFeatured: true,
          isAvailable: true,
          isInSalesChannel: false,
        })
        await createCandidate({
          suffix: "out-of-stock",
          brandId: brandA.id,
          hasPurpose: false,
          isFeatured: true,
          isAvailable: false,
        })

        const result = await createMedusaRelatedProductsQueryAdapter(
          container,
        ).selectForProduct(current.id, [storeAccess.salesChannelId])

        expect(result.samePurpose.map((item) => item.id)).toEqual([
          purposeFirst.id,
          purposeSecond.id,
        ])
        expect(result.sameBrand?.id).toBe(sameBrand.id)
      })
    })
  },
})

jest.setTimeout(300_000)
