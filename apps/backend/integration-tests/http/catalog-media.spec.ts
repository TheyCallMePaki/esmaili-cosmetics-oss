import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createSafeRasterFixture } from "../../src/lib/catalog-media/__tests__/fixtures"
import { CATALOG_MEDIA_MODULE } from "../../src/modules/catalog-media"
import type CatalogMediaModuleService from "../../src/modules/catalog-media/service"
import { OPERATIONS_MODULE } from "../../src/modules/operations"
import type OperationsModuleService from "../../src/modules/operations/service"
import { approveMediaWorkflow } from "../../src/workflows/catalog-media/approve-media"
import { processMediaWorkflow } from "../../src/workflows/catalog-media/process-media"
import {
  rejectMediaWorkflow,
  submitMediaReviewWorkflow,
} from "../../src/workflows/catalog-media/submit-review"

const digestPattern = /^[a-f0-9]{64}$/u

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let storageRoot: string

    beforeEach(async () => {
      storageRoot = await mkdtemp(join(tmpdir(), "esmaili-media-workflow-"))
      process.env.MEDIA_STORAGE_DRIVER = "filesystem"
      process.env.MEDIA_FILESYSTEM_ROOT = storageRoot
      process.env.MEDIA_SERVING_ENABLED = "false"
    })

    afterEach(async () => {
      delete process.env.MEDIA_STORAGE_DRIVER
      delete process.env.MEDIA_FILESYSTEM_ROOT
      delete process.env.MEDIA_SERVING_ENABLED
      await rm(storageRoot, { recursive: true, force: true })
    })

    const createProduct = async (suffix: string) => {
      const productService = getContainer().resolve(Modules.PRODUCT)
      const product = await productService.createProducts({
        title: `Media workflow ${suffix}`,
        handle: `media-workflow-${suffix}`,
        status: "draft",
      })
      const variant = await productService.createProductVariants({
        product_id: product.id,
        title: "Default",
        sku: `MEDIA-${suffix.toUpperCase()}`,
        manage_inventory: false,
      })
      return { product, variant }
    }

    describe("catalog media workflows", () => {
      it("processes, reviews, rejects, and approves provenance-backed derivatives with audits", async () => {
        const container = getContainer()
        const { product, variant } = await createProduct("happy")
        const sourceBytes = await createSafeRasterFixture({
          format: "jpeg",
          width: 800,
          height: 600,
          includeExif: true,
        })

        const { result: processed } = await processMediaWorkflow(container).run({
          input: {
            product_id: product.id,
            product_variant_id: variant.id,
            purpose: "primary",
            alt_text: "تصویر اصلی محصول آزمایشی",
            sort_order: 0,
            source_type: "manufacturer",
            source_url: "https://manufacturer.example/media/happy",
            store_owned_reference: null,
            permission_basis: "Manufacturer permits retailer catalog use",
            packaging_match_checklist: {
              brand: true,
              product_name: true,
              variant_or_size: true,
              packaging_version: true,
            },
            source_bytes_base64: sourceBytes.toString("base64"),
            actor_id: "user_media_editor",
            occurred_at: new Date("2026-09-14T09:00:00.000Z"),
            audit_event: {
              action: "catalog.media.process",
              target_type: "product",
              target_id: product.id,
            },
          },
        })

        expect(processed).toMatchObject({
          productId: product.id,
          productVariantId: variant.id,
          state: "editing",
          revision: 2,
          derivativeCount: 4,
          originalDigestSha256: expect.stringMatching(digestPattern),
          masterDigestSha256: expect.stringMatching(digestPattern),
          auditEventId: expect.stringMatching(/^audit_/u),
        })
        const mediaService = container.resolve<CatalogMediaModuleService>(
          CATALOG_MEDIA_MODULE,
        )
        const processedAsset = await mediaService.retrieveMediaAsset(
          processed.assetId,
          { relations: ["derivatives"] },
        )
        expect(processedAsset.derivatives).toHaveLength(4)
        await expect(
          Promise.all(
            [
              processedAsset.master_storage_key,
              ...processedAsset.derivatives.map(
                (derivative: any) => derivative.storage_key,
              ),
            ].map(async (key) => {
              const path = join(storageRoot, key)
              return (await readdir(join(path, ".."))).includes(path.split("/").at(-1)!)
            }),
          ),
        ).resolves.toEqual([true, true, true, true, true])

        const { result: submitted } = await submitMediaReviewWorkflow(container).run({
          input: {
            asset_id: processed.assetId,
            expected_revision: 2,
            expected_master_digest_sha256: processed.masterDigestSha256,
            actor_id: "user_media_editor",
            occurred_at: new Date("2026-09-14T09:01:00.000Z"),
            audit_event: {
              action: "catalog.media.submit-review",
              target_type: "media_asset",
              target_id: processed.assetId,
            },
          },
        })
        expect(submitted).toMatchObject({ state: "review", revision: 3 })

        // Development delivery: nothing is served before approval, even when enabled.
        const deliverable = processedAsset.derivatives.find(
          (derivative: any) => derivative.format === "webp" && derivative.width === 640,
        )!
        const fetchMedia = (key: string) =>
          api.get(`/${key}`, { validateStatus: () => true, responseType: "arraybuffer" })
        process.env.MEDIA_SERVING_ENABLED = "true"
        expect((await fetchMedia(deliverable.storage_key)).status).toBe(404)

        const { result: rejected } = await rejectMediaWorkflow(container).run({
          input: {
            asset_id: processed.assetId,
            expected_revision: 3,
            expected_master_digest_sha256: processed.masterDigestSha256,
            rejection_reason: "The photographed shade is not the supplied variant",
            actor_id: "user_media_reviewer",
            occurred_at: new Date("2026-09-14T09:02:00.000Z"),
            audit_event: {
              action: "catalog.media.reject",
              target_type: "media_asset",
              target_id: processed.assetId,
            },
          },
        })
        expect(rejected).toMatchObject({ state: "editing", revision: 4 })

        await submitMediaReviewWorkflow(container).run({
          input: {
            asset_id: processed.assetId,
            expected_revision: 4,
            expected_master_digest_sha256: processed.masterDigestSha256,
            actor_id: "user_media_editor",
            occurred_at: new Date("2026-09-14T09:03:00.000Z"),
            audit_event: {
              action: "catalog.media.submit-review",
              target_type: "media_asset",
              target_id: processed.assetId,
            },
          },
        })
        const { result: approved } = await approveMediaWorkflow(container).run({
          input: {
            asset_id: processed.assetId,
            expected_revision: 5,
            expected_master_digest_sha256: processed.masterDigestSha256,
            actor_id: "user_media_reviewer",
            occurred_at: new Date("2026-09-14T09:04:00.000Z"),
            audit_event: {
              action: "catalog.media.approve",
              target_type: "media_asset",
              target_id: processed.assetId,
            },
          },
        })
        expect(approved).toMatchObject({ state: "approved", revision: 6 })

        const served = await fetchMedia(deliverable.storage_key)
        expect(served.status).toBe(200)
        expect(served.headers["content-type"]).toBe("image/webp")
        expect(served.headers["x-content-type-options"]).toBe("nosniff")
        expect(Buffer.from(served.data)).toEqual(
          await readFile(join(storageRoot, deliverable.storage_key)),
        )
        expect((await fetchMedia(processedAsset.master_storage_key!)).status).toBe(404)
        process.env.MEDIA_SERVING_ENABLED = "false"
        expect((await fetchMedia(deliverable.storage_key)).status).toBe(404)

        const operationsService = container.resolve<OperationsModuleService>(
          OPERATIONS_MODULE,
        )
        const events = await operationsService.listAuditEvents(
          { target_id: processed.assetId },
          { order: { occurred_at: "ASC" } },
        )
        expect(events.map((event) => event.action)).toEqual([
          "catalog.media.submit-review",
          "catalog.media.reject",
          "catalog.media.submit-review",
          "catalog.media.approve",
        ])
        expect(
          await operationsService.listAuditEvents({
            action: "catalog.media.process",
          }),
        ).toEqual([
          expect.objectContaining({
            actor_id: "user_media_editor",
            target_id: product.id,
            digest_sha256: processed.masterDigestSha256,
          }),
        ])
      })

      it("removes generated files and records when a downstream audit check fails", async () => {
        const container = getContainer()
        const { product } = await createProduct("rollback")
        const sourceBytes = await createSafeRasterFixture({
          format: "png",
          width: 640,
          height: 480,
        })

        const failed = await processMediaWorkflow(container).run({
          throwOnError: false,
          input: {
            product_id: product.id,
            product_variant_id: null,
            purpose: "gallery",
            alt_text: "تصویر آزمایشی بازگشت‌پذیر",
            sort_order: 1,
            source_type: "store_owned",
            source_url: null,
            store_owned_reference: "client-photo-session-2026-09",
            permission_basis: "Client owns and supplied the photograph",
            packaging_match_checklist: {
              brand: true,
              product_name: true,
              variant_or_size: true,
              packaging_version: true,
            },
            source_bytes_base64: sourceBytes.toString("base64"),
            actor_id: "user_media_editor",
            occurred_at: new Date("2026-09-14T10:00:00.000Z"),
            audit_event: {
              action: "catalog.media.process",
              target_type: "product",
              target_id: "prod_wrong_target",
            },
          },
        })

        expect(failed.result).toMatchObject({
          productId: product.id,
          state: "editing",
        })
        expect(failed.errors).toEqual([
          expect.objectContaining({
            error: expect.objectContaining({
              message: expect.stringMatching(/audit target/i),
            }),
          }),
        ])
        const mediaService = container.resolve<CatalogMediaModuleService>(
          CATALOG_MEDIA_MODULE,
        )
        expect(
          await mediaService.listMediaAssets({ product_id: product.id }),
        ).toEqual([])
        const storedEntries = await readdir(storageRoot, { recursive: true })
        expect(
          storedEntries.filter((entry) => /\.(?:avif|webp)$/u.test(entry)),
        ).toEqual([])
      })
    })
  },
})

jest.setTimeout(300_000)
