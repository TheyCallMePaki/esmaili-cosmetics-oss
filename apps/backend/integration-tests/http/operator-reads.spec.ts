import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { createSafeRasterFixture } from "../../src/lib/catalog-media/__tests__/fixtures"
import { PRODUCT_REVIEW_MODULE } from "../../src/modules/product-review"
import type ProductReviewModuleService from "../../src/modules/product-review/service"
import { processMediaWorkflow } from "../../src/workflows/catalog-media/process-media"
import { moderateReviewWorkflow } from "../../src/workflows/product-review/moderate-review"
import { operatorBearer } from "../operator-bearer"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let storageRoot: string

    beforeAll(async () => {
      storageRoot = await mkdtemp(join(tmpdir(), "esmaili-operator-reads-"))
      process.env.MEDIA_STORAGE_DRIVER = "filesystem"
      process.env.MEDIA_FILESYSTEM_ROOT = storageRoot
      process.env.MEDIA_SERVING_ENABLED = "false"
    })

    afterAll(async () => {
      delete process.env.MEDIA_STORAGE_DRIVER
      delete process.env.MEDIA_FILESYSTEM_ROOT
      delete process.env.MEDIA_SERVING_ENABLED
      await rm(storageRoot, { recursive: true, force: true })
    })

    const createProduct = async (suffix: string) =>
      getContainer()
        .resolve(Modules.PRODUCT)
        .createProducts({
          title: `Operator reads ${suffix}`,
          handle: `operator-reads-${suffix}`,
          status: "draft",
        })

    describe("moderation queue", () => {
      it("lists pending reviews oldest first with their product, and filters by state", async () => {
        const container = getContainer()
        const reviews =
          container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        const product = await createProduct("queue")

        const newer = await reviews.createPendingReview({
          display_name: "Newer shopper",
          text: "Second review",
          verification: "unverified",
          submitted_at: new Date("2026-09-20T10:00:00.000Z"),
        })
        const older = await reviews.createPendingReview({
          display_name: "Older shopper",
          text: "First review",
          verification: "verified_purchase",
          submitted_at: new Date("2026-09-19T10:00:00.000Z"),
        })
        const approved = await reviews.createPendingReview({
          display_name: "Approved shopper",
          text: "Approved review",
          verification: "unverified",
          submitted_at: new Date("2026-09-18T10:00:00.000Z"),
        })
        for (const review of [newer, older, approved]) {
          await link.create({
            [PRODUCT_REVIEW_MODULE]: { product_review_id: review.id },
            [Modules.PRODUCT]: { product_id: product.id },
          })
        }
        await moderateReviewWorkflow(container).run({
          input: {
            review_id: approved.id,
            decision: "approved",
            expected_revision: 0,
            rejection_reason: null,
            actor_id: "user_operator",
            occurred_at: new Date("2026-09-21T10:00:00.000Z"),
            audit_event: {
              action: "catalog.review.approve",
              target_type: "product_review",
              target_id: approved.id,
            },
          },
        })

        const pending = await api.get("/admin/product-reviews", operatorBearer())
        expect(pending.status).toBe(200)
        expect(pending.data.count).toBe(2)
        expect(pending.data.reviews.map((review: any) => review.id)).toEqual([
          older.id,
          newer.id,
        ])
        expect(pending.data.reviews[0]).toMatchObject({
          display_name: "Older shopper",
          text: "First review",
          state: "pending",
          verification: "verified_purchase",
          revision: 0,
          replies: [],
          product: { id: product.id, title: "Operator reads queue" },
        })

        const approvedList = await api.get(
          "/admin/product-reviews?state=approved",
          operatorBearer(),
        )
        expect(approvedList.data.count).toBe(1)
        expect(approvedList.data.reviews[0]).toMatchObject({
          id: approved.id,
          state: "approved",
          revision: 1,
          product: { id: product.id },
        })

        const paged = await api.get(
          "/admin/product-reviews?limit=1&offset=1",
          operatorBearer(),
        )
        expect(paged.data.count).toBe(2)
        expect(paged.data.reviews.map((review: any) => review.id)).toEqual([
          newer.id,
        ])

        const invalid = await api
          .get("/admin/product-reviews?state=deleted", operatorBearer())
          .catch((error: any) => error.response)
        expect(invalid.status).toBe(400)
      })
    })

    const processMedia = async (productId: string, reference: string) => {
      const source = await createSafeRasterFixture({
        format: "jpeg",
        width: 800,
        height: 600,
      })
      const { result } = await processMediaWorkflow(getContainer()).run({
        input: {
          product_id: productId,
          product_variant_id: null,
          purpose: "primary",
          alt_text: "نمای بسته",
          sort_order: 0,
          source_type: "store_owned",
          source_url: null,
          store_owned_reference: reference,
          permission_basis: "Photographed in store",
          packaging_match_checklist: {
            brand: true,
            product_name: true,
            variant_or_size: true,
            packaging_version: true,
          },
          source_bytes_base64: source.toString("base64"),
          actor_id: "user_operator",
          occurred_at: new Date("2026-09-22T10:00:00.000Z"),
          audit_event: {
            action: "catalog.media.process",
            target_type: "product",
            target_id: productId,
          },
        },
      })
      return result
    }

    describe("media review list", () => {
      it("lists one state at a time with the product title and no storage keys", async () => {
        const product = await createProduct("media-list")
        const inReview = await processMedia(product.id, "STORE-LIST-1")
        const editing = await processMedia(product.id, "STORE-LIST-2")
        await api.post(
          `/admin/catalog-media/${inReview.assetId}/submit-review`,
          {
            expectedRevision: inReview.revision,
            expectedMasterDigestSha256: inReview.masterDigestSha256,
          },
          operatorBearer(),
        )

        const queue = await api.get("/admin/catalog-media", operatorBearer())
        expect(queue.status).toBe(200)
        expect(queue.data.count).toBe(1)
        expect(queue.data.media[0]).toMatchObject({
          id: inReview.assetId,
          state: "review",
          revision: inReview.revision + 1,
          product: { id: product.id, title: "Operator reads media-list" },
          master_digest_sha256: inReview.masterDigestSha256,
        })
        expect(queue.data.media[0].derivatives.length).toBeGreaterThan(0)
        expect(JSON.stringify(queue.data)).not.toMatch(/storage_key/)

        const drafts = await api.get(
          "/admin/catalog-media?state=editing&limit=10",
          operatorBearer(),
        )
        expect(drafts.data.media.map((item: any) => item.id)).toEqual([
          editing.assetId,
        ])

        const detail = await api.get(
          `/admin/catalog-media/${editing.assetId}`,
          operatorBearer(),
        )
        expect(detail.data.media).toMatchObject({
          id: editing.assetId,
          product: { title: "Operator reads media-list" },
          store_owned_reference: "STORE-LIST-2",
        })
        expect(JSON.stringify(detail.data)).not.toMatch(/storage_key/)

        const invalid = await api
          .get("/admin/catalog-media?state=missing", operatorBearer())
          .catch((error: any) => error.response)
        expect(invalid.status).toBe(400)
      })
    })

    describe("media derivative preview", () => {
      it("serves a current derivative only to an operator, privately", async () => {
        const container = getContainer()
        const product = await createProduct("preview")
        const source = await createSafeRasterFixture({
          format: "jpeg",
          width: 800,
          height: 600,
        })
        const { result: processed } = await processMediaWorkflow(container).run({
          input: {
            product_id: product.id,
            product_variant_id: null,
            purpose: "primary",
            alt_text: "پیش‌نمایش",
            sort_order: 0,
            source_type: "store_owned",
            source_url: null,
            store_owned_reference: "STORE-PREVIEW-1",
            permission_basis: "Photographed in store",
            packaging_match_checklist: {
              brand: true,
              product_name: true,
              variant_or_size: true,
              packaging_version: true,
            },
            source_bytes_base64: source.toString("base64"),
            actor_id: "user_operator",
            occurred_at: new Date("2026-09-22T10:00:00.000Z"),
            audit_event: {
              action: "catalog.media.process",
              target_type: "product",
              target_id: product.id,
            },
          },
        })

        const detail = await api.get(
          `/admin/catalog-media/${processed.assetId}`,
          operatorBearer(),
        )
        const webp = detail.data.media.derivatives.find(
          (item: any) => item.format === "webp" && item.width === 320,
        )
        const path = `/admin/catalog-media/${processed.assetId}/derivatives/${webp.id}`

        const preview = await api.get(path, {
          ...operatorBearer(),
          responseType: "arraybuffer",
        })
        expect(preview.status).toBe(200)
        expect(preview.headers["content-type"]).toBe("image/webp")
        expect(preview.headers["cache-control"]).toBe("private, no-store")
        expect(Buffer.from(preview.data).length).toBe(Number(webp.byte_size))

        const anonymous = await api.get(path).catch((error: any) => error.response)
        expect(anonymous.status).toBe(401)

        const unenrolled = await api
          .get(path, operatorBearer({ mfa_enabled: false }))
          .catch((error: any) => error.response)
        expect(unenrolled.status).toBe(403)

        const foreign = await api
          .get(
            `/admin/catalog-media/media_01OTHERASSET/derivatives/${webp.id}`,
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(foreign.status).toBe(404)
      })
    })
  },
})

jest.setTimeout(300_000)
