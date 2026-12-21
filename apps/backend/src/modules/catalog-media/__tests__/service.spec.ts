import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { CATALOG_MEDIA_MODULE } from ".."
import { MediaAsset } from "../models/media-asset"
import { MediaDerivative } from "../models/media-derivative"
import CatalogMediaModuleService from "../service"

const moduleModels = [MediaAsset, MediaDerivative]
const firstDigest = "a".repeat(64)
const masterDigest = "b".repeat(64)

const sourceInput = () => ({
  product_id: "prod_media_1",
  product_variant_id: null,
  purpose: "primary" as const,
  alt_text: "تصویر اصلی محصول",
  sort_order: 0,
  source_type: "manufacturer" as const,
  source_url: "https://manufacturer.example/products/item-1",
  store_owned_reference: null,
  permission_basis: "Manufacturer press assets permit retailer use",
  original_digest_sha256: firstDigest,
  packaging_match_checklist: {
    brand: true,
    product_name: true,
    variant_or_size: true,
    packaging_version: true,
  },
  actor_id: "user_media_editor",
  recorded_at: new Date("2026-09-14T08:00:00.000Z"),
})

const derivativeInput = [
  {
    format: "avif" as const,
    width: 320,
    height: 240,
    mime_type: "image/avif" as const,
    byte_size: 800,
    digest_sha256: "c".repeat(64),
    storage_key: `catalog-media/media_fixture/${masterDigest}/320.avif`,
    master_digest_sha256: masterDigest,
  },
  {
    format: "webp" as const,
    width: 320,
    height: 240,
    mime_type: "image/webp" as const,
    byte_size: 1_000,
    digest_sha256: "d".repeat(64),
    storage_key: `catalog-media/media_fixture/${masterDigest}/320.webp`,
    master_digest_sha256: masterDigest,
  },
]

moduleIntegrationTestRunner<CatalogMediaModuleService>({
  moduleName: CATALOG_MEDIA_MODULE,
  moduleModels,
  resolve: "./src/modules/catalog-media",
  testSuite: ({ service }) => {
    describe("CatalogMediaModuleService", () => {
      it("enforces source provenance and the review state machine", async () => {
        const source = await service.createSourceRecord(sourceInput())
        expect(source).toMatchObject({
          state: "source_recorded",
          source_type: "manufacturer",
          original_digest_sha256: firstDigest,
          source_recorded_by: "user_media_editor",
          revision: 1,
        })

        const processed = await service.completeProcessing({
          id: source.id,
          expected_revision: 1,
          expected_original_digest_sha256: firstDigest,
          master_digest_sha256: masterDigest,
          master_storage_key: `catalog-media/${source.id}/${masterDigest}/master.webp`,
          master_width: 800,
          master_height: 600,
          actor_id: "user_media_editor",
          processed_at: new Date("2026-09-14T08:01:00.000Z"),
          derivatives: derivativeInput.map((item) => ({
            ...item,
            storage_key: item.storage_key.replace("media_fixture", source.id),
          })),
        })
        expect(processed).toMatchObject({ state: "editing", revision: 2 })

        const submitted = await service.submitForReview({
          id: source.id,
          expected_revision: 2,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_editor",
          submitted_at: new Date("2026-09-14T08:02:00.000Z"),
        })
        expect(submitted).toMatchObject({ state: "review", revision: 3 })

        const rejected = await service.rejectReview({
          id: source.id,
          expected_revision: 3,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_reviewer",
          reviewed_at: new Date("2026-09-14T08:03:00.000Z"),
          rejection_reason: "Packaging shade does not match the supplied unit",
        })
        expect(rejected).toMatchObject({
          state: "editing",
          revision: 4,
          reviewed_by: "user_media_reviewer",
          rejection_reason: expect.stringMatching(/shade/i),
        })

        await service.submitForReview({
          id: source.id,
          expected_revision: 4,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_editor",
          submitted_at: new Date("2026-09-14T08:04:00.000Z"),
        })
        const approved = await service.approveReview({
          id: source.id,
          expected_revision: 5,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_reviewer",
          approved_at: new Date("2026-09-14T08:05:00.000Z"),
        })
        expect(approved).toMatchObject({
          state: "approved",
          revision: 6,
          reviewed_by: "user_media_reviewer",
          approved_at: new Date("2026-09-14T08:05:00.000Z"),
          rejection_reason: null,
        })
        expect(
          await service.listMediaDerivatives({ media_asset_id: source.id }),
        ).toEqual([
          expect.objectContaining({ approved_by: "user_media_reviewer" }),
          expect.objectContaining({ approved_by: "user_media_reviewer" }),
        ])
      })

      it("invalidates approval when a source or cleaned-master digest changes", async () => {
        const source = await service.createSourceRecord(sourceInput())
        await service.completeProcessing({
          id: source.id,
          expected_revision: 1,
          expected_original_digest_sha256: firstDigest,
          master_digest_sha256: masterDigest,
          master_storage_key: `catalog-media/${source.id}/${masterDigest}/master.webp`,
          master_width: 800,
          master_height: 600,
          actor_id: "user_media_editor",
          processed_at: new Date("2026-09-14T08:01:00.000Z"),
          derivatives: derivativeInput.map((item) => ({
            ...item,
            storage_key: item.storage_key.replace("media_fixture", source.id),
          })),
        })
        await service.submitForReview({
          id: source.id,
          expected_revision: 2,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_editor",
          submitted_at: new Date("2026-09-14T08:02:00.000Z"),
        })
        await service.approveReview({
          id: source.id,
          expected_revision: 3,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_reviewer",
          approved_at: new Date("2026-09-14T08:03:00.000Z"),
        })

        const invalidated = await service.invalidateApprovalForDigestChange({
          id: source.id,
          expected_revision: 4,
          original_digest_sha256: "e".repeat(64),
          master_digest_sha256: "f".repeat(64),
          master_storage_key: `catalog-media/${source.id}/${"f".repeat(64)}/master.webp`,
          master_width: 800,
          master_height: 600,
          actor_id: "user_media_editor",
          changed_at: new Date("2026-09-14T08:04:00.000Z"),
        })

        expect(invalidated).toMatchObject({
          state: "editing",
          revision: 5,
          approved_at: null,
          reviewed_by: null,
          original_digest_sha256: "e".repeat(64),
          master_digest_sha256: "f".repeat(64),
        })
        expect(
          await service.listMediaDerivatives({ media_asset_id: source.id }),
        ).toEqual([
          expect.objectContaining({ approved_by: null, approved_at: null }),
          expect.objectContaining({ approved_by: null, approved_at: null }),
        ])
      })

      it("projects only approved, current-master derivatives to the public catalog", async () => {
        const source = await service.createSourceRecord(sourceInput())
        await service.completeProcessing({
          id: source.id,
          expected_revision: 1,
          expected_original_digest_sha256: firstDigest,
          master_digest_sha256: masterDigest,
          master_storage_key: `catalog-media/${source.id}/${masterDigest}/master.webp`,
          master_width: 800,
          master_height: 600,
          actor_id: "user_media_editor",
          processed_at: new Date("2026-09-14T08:01:00.000Z"),
          derivatives: derivativeInput.map((item) => ({
            ...item,
            storage_key: item.storage_key.replace("media_fixture", source.id),
          })),
        })

        await expect(
          service.listApprovedPublicImages({
            product_id: "prod_media_1",
            public_base_url: "https://media.example/",
          }),
        ).resolves.toEqual([])

        await service.submitForReview({
          id: source.id,
          expected_revision: 2,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_editor",
          submitted_at: new Date("2026-09-14T08:02:00.000Z"),
        })
        await service.approveReview({
          id: source.id,
          expected_revision: 3,
          expected_master_digest_sha256: masterDigest,
          actor_id: "user_media_reviewer",
          approved_at: new Date("2026-09-14T08:03:00.000Z"),
        })

        await expect(
          service.listApprovedPublicImages({
            product_id: "prod_media_1",
            public_base_url: "https://media.example/",
          }),
        ).resolves.toEqual([
          {
            assetId: source.id,
            purpose: "primary",
            sortOrder: 0,
            image: {
              alt: "تصویر اصلی محصول",
              width: 320,
              height: 240,
              sources: [
                {
                  src: expect.stringMatching(/\.avif$/u),
                  type: "image/avif",
                  width: 320,
                },
                {
                  src: expect.stringMatching(/\.webp$/u),
                  type: "image/webp",
                  width: 320,
                },
              ],
            },
          },
        ])
      })

      it("rejects ambiguous provenance and direct state mutation", async () => {
        await expect(
          service.createSourceRecord({
            ...sourceInput(),
            store_owned_reference: "client-shoot-01",
          }),
        ).rejects.toThrow(/exactly one source reference/i)

        const source = await service.createSourceRecord(sourceInput())
        await expect(
          service.updateMediaAssets({ id: source.id, state: "approved" }),
        ).rejects.toThrow(/workflow methods/i)
      })
    })
  },
})

jest.setTimeout(300_000)
