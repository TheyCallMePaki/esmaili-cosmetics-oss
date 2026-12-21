import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createSafeRasterFixture } from "../../src/lib/catalog-media/__tests__/fixtures"
import { PRODUCT_REVIEW_MODULE } from "../../src/modules/product-review"
import type ProductReviewModuleService from "../../src/modules/product-review/service"
import { processMediaWorkflow } from "../../src/workflows/catalog-media/process-media"
import { operatorBearer } from "../operator-bearer"

// The operator screens tell a stale revision apart from invalid input and
// from a server fault, so workflow refusals must keep their HTTP meaning.
medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let storageRoot: string

    beforeAll(async () => {
      storageRoot = await mkdtemp(join(tmpdir(), "esmaili-operator-writes-"))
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

    const createReview = (suffix: string) =>
      getContainer()
        .resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
        .createPendingReview({
          display_name: `Writer ${suffix}`,
          text: `Review ${suffix}`,
          verification: "unverified",
          submitted_at: new Date("2026-09-20T10:00:00.000Z"),
        })

    describe("review moderation refusals", () => {
      it("answers a stale revision with 409 and keeps the first decision", async () => {
        const review = await createReview("stale")

        const approved = await api.post(
          `/admin/product-reviews/${review.id}/approve`,
          { expectedRevision: 0 },
          operatorBearer(),
        )
        expect(approved.status).toBe(200)

        const stale = await api
          .post(
            `/admin/product-reviews/${review.id}/reject`,
            { expectedRevision: 0, rejectionReason: "Too late" },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(stale.status).toBe(409)

        const stored = await getContainer()
          .resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
          .retrieveProductReview(review.id)
        expect(stored).toMatchObject({ state: "approved", revision: 1 })
      })

      it("answers a blank rejection reason with 400, not a server fault", async () => {
        const review = await createReview("blank")

        const blank = await api
          .post(
            `/admin/product-reviews/${review.id}/reject`,
            { expectedRevision: 0, rejectionReason: "   " },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(blank.status).toBe(400)
      })

      it("answers a second official reply with 409", async () => {
        const review = await createReview("reply")
        await api.post(
          `/admin/product-reviews/${review.id}/approve`,
          { expectedRevision: 0 },
          operatorBearer(),
        )
        const first = await api.post(
          `/admin/product-reviews/${review.id}/reply`,
          { expectedRevision: 1, text: "پاسخ فروشگاه" },
          operatorBearer(),
        )
        expect(first.status).toBe(200)

        const second = await api
          .post(
            `/admin/product-reviews/${review.id}/reply`,
            { expectedRevision: 2, text: "پاسخ دوم" },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(second.status).toBe(409)
      })

      it("answers an unknown review with 404", async () => {
        const missing = await api
          .post(
            "/admin/product-reviews/review_01MISSING/approve",
            { expectedRevision: 0 },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(missing.status).toBe(404)
      })
    })

    describe("media review refusals", () => {
      it("answers a stale revision with 409 and a changed master with 409", async () => {
        const container = getContainer()
        const product = await container.resolve(Modules.PRODUCT).createProducts({
          title: "Operator writes media",
          handle: "operator-writes-media",
          status: "draft",
        })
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
            alt_text: "نمای بسته",
            sort_order: 0,
            source_type: "store_owned",
            source_url: null,
            store_owned_reference: "STORE-WRITES-1",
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
        const path = `/admin/catalog-media/${processed.assetId}`

        const submitted = await api.post(
          `${path}/submit-review`,
          {
            expectedRevision: processed.revision,
            expectedMasterDigestSha256: processed.masterDigestSha256,
          },
          operatorBearer(),
        )
        expect(submitted.status).toBe(200)

        const staleRevision = await api
          .post(
            `${path}/approve`,
            {
              expectedRevision: processed.revision,
              expectedMasterDigestSha256: processed.masterDigestSha256,
            },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(staleRevision.status).toBe(409)

        const changedMaster = await api
          .post(
            `${path}/approve`,
            {
              expectedRevision: processed.revision + 1,
              expectedMasterDigestSha256: "0".repeat(64),
            },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(changedMaster.status).toBe(409)

        const blankReason = await api
          .post(
            `${path}/reject`,
            {
              expectedRevision: processed.revision + 1,
              expectedMasterDigestSha256: processed.masterDigestSha256,
              rejectionReason: " ",
            },
            operatorBearer(),
          )
          .catch((error: any) => error.response)
        expect(blankReason.status).toBe(400)

        const detail = await api.get(path, operatorBearer())
        expect(detail.data.media).toMatchObject({
          state: "review",
          revision: processed.revision + 1,
        })
      })
    })
  },
})

jest.setTimeout(300_000)
