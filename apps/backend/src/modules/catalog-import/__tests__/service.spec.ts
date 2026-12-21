import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { CATALOG_IMPORT_MODULE } from ".."
import { ImportRow } from "../models/import-row"
import { ImportRun } from "../models/import-run"
import CatalogImportModuleService from "../service"

const moduleModels = [ImportRun, ImportRow]

const previewInput = () => ({
  adapterId: "synthetic-v1",
  previewVersion: 1,
  digestSha256: "a".repeat(64),
  byteCount: 128,
  sourceFileName: "catalog.csv",
  sourceMediaType: "text/csv",
  createdBy: "user_importer",
  summary: {
    totalRows: 2,
    newCount: 1,
    changedCount: 0,
    unchangedCount: 0,
    warningCount: 1,
    rejectedCount: 1,
    warnings: [
      {
        code: "MISSING_CURRENT_SKU" as const,
        sku: "MISSING-1",
        explanation: "Current SKU is absent from this file and will not be changed",
      },
    ],
  },
  rows: [
    {
      rowNumber: 2,
      sku: "NEW-1",
      state: "new" as const,
      differences: [
        { field: "title" as const, before: null, after: "New product" },
        {
          field: "imported_value_toman" as const,
          before: null,
          after: 100_000,
        },
        { field: "stock" as const, before: null, after: 2 },
      ],
      rejections: [],
      rejectionCodes: [],
      original: {
        sku: "NEW-1",
        title: "New product",
        imported_value_toman: "100000",
        stock: "2",
      },
      source: {
        stableSku: "NEW-1",
        title: "New product",
        importedValueToman: 100_000,
        stock: 2,
      },
    },
    {
      rowNumber: 3,
      sku: null,
      state: "rejected" as const,
      differences: [],
      rejections: [
        {
          field: "sku" as const,
          code: "SKU_INVALID" as const,
          explanation: "SKU must be a supported stable identifier",
        },
      ],
      rejectionCodes: ["SKU_INVALID" as const],
      original: {
        sku: "BAD SKU",
        title: "Rejected",
        imported_value_toman: "100000",
        stock: "2",
      },
      source: null,
    },
  ],
})

moduleIntegrationTestRunner<CatalogImportModuleService>({
  moduleName: CATALOG_IMPORT_MODULE,
  moduleModels,
  resolve: "./src/modules/catalog-import",
  testSuite: ({ service }) => {
    describe("CatalogImportModuleService", () => {
      it("persists immutable synthetic preview run and row snapshots", async () => {
        const first = await service.createPreviewSnapshot(previewInput())
        const stored = await service.retrieveImportRun(first.id, {
          relations: ["rows"],
        })

        expect(stored).toMatchObject({
          adapter_id: "synthetic-v1",
          status: "preview",
          preview_version: 1,
          source_digest_sha256: "a".repeat(64),
          source_byte_count: 128,
          source_file_name: "catalog.csv",
          source_media_type: "text/csv",
          created_by: "user_importer",
          total_rows: 2,
          new_count: 1,
          changed_count: 0,
          unchanged_count: 0,
          warning_count: 1,
          rejected_count: 1,
          summary_warnings: [
            expect.objectContaining({
              code: "MISSING_CURRENT_SKU",
              sku: "MISSING-1",
            }),
          ],
        })
        expect(stored).not.toHaveProperty("bytes")
        expect(stored.rows).toHaveLength(2)
        expect(stored.rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              adapter_id: "synthetic-v1",
              row_number: 2,
              state: "new",
              stable_sku: "NEW-1",
              source_title: "New product",
              source_imported_value_toman: 100_000,
              source_stock: 2,
              original_values: expect.objectContaining({ sku: "NEW-1" }),
              differences: expect.arrayContaining([
                expect.objectContaining({ field: "stock", after: 2 }),
              ]),
              rejections: [],
            }),
            expect.objectContaining({
              adapter_id: "synthetic-v1",
              row_number: 3,
              state: "rejected",
              stable_sku: null,
              rejections: [expect.objectContaining({ code: "SKU_INVALID" })],
            }),
          ]),
        )

        await expect(
          service.updateImportRuns({ id: first.id, source_file_name: "changed.csv" }),
        ).rejects.toThrow(/immutable/i)
        await expect(
          service.updateImportRows({
            id: stored.rows[0].id,
            source_title: "Changed",
          }),
        ).rejects.toThrow(/immutable/i)
        await expect(service.deleteImportRuns(first.id)).rejects.toThrow(/immutable/i)
        await expect(service.softDeleteImportRows([stored.rows[0].id])).rejects.toThrow(
          /immutable/i,
        )
        await expect(
          service.createImportRuns({
            adapter_id: "synthetic-v1",
            preview_version: 1,
            source_digest_sha256: "b".repeat(64),
            source_byte_count: 1,
            source_file_name: "b.csv",
            source_media_type: "text/csv",
            created_by: "user_importer",
            total_rows: 0,
            new_count: 0,
            changed_count: 0,
            unchanged_count: 0,
            warning_count: 0,
            rejected_count: 0,
            summary_warnings: [],
          }),
        ).rejects.toThrow(/createPreviewSnapshot/i)

        const second = await service.createPreviewSnapshot(previewInput())
        expect(second.id).not.toBe(first.id)
        expect(
          await service.listImportRuns({ source_digest_sha256: "a".repeat(64) }),
        ).toHaveLength(2)
      })

      it("rejects inconsistent snapshots before persisting a run", async () => {
        const inconsistent = previewInput()
        inconsistent.summary.totalRows = 3

        await expect(service.createPreviewSnapshot(inconsistent)).rejects.toThrow(
          /summary counts/i,
        )
        expect(await service.listImportRuns()).toEqual([])

        const duplicateRows = previewInput()
        duplicateRows.rows[1].rowNumber = 2
        await expect(service.createPreviewSnapshot(duplicateRows)).rejects.toThrow(
          /row numbers/i,
        )
        expect(await service.listImportRuns()).toEqual([])
      })

      it("confirms one exact preview revision once and replays its stored summary", async () => {
        const preview = await service.createPreviewSnapshot(previewInput())
        const occurredAt = new Date("2026-09-12T00:00:00.000Z")

        const begun = await service.beginConfirmation({
          id: preview.id,
          digest_sha256: "a".repeat(64),
          preview_version: 1,
          actor_id: "user_confirmer",
          occurred_at: occurredAt,
        })

        expect(begun).toMatchObject({
          mode: "apply",
          snapshot: {
            status: "preview",
            confirmed_by: null,
            confirmed_at: null,
            confirmation_summary: null,
          },
          run: {
            id: preview.id,
            status: "confirming",
            confirmed_by: "user_confirmer",
            confirmed_at: null,
          },
        })

        const summary = {
          runId: preview.id,
          digestSha256: "a".repeat(64),
          previewVersion: 1,
          createdCount: 1,
          updatedCount: 0,
          unchangedCount: 0,
          rejectedCount: 1,
          missingCount: 1,
        }
        await service.completeConfirmation({
          id: preview.id,
          actor_id: "user_confirmer",
          occurred_at: occurredAt,
          summary,
        })

        expect(await service.retrieveImportRun(preview.id)).toMatchObject({
          status: "confirmed",
          confirmed_by: "user_confirmer",
          confirmed_at: occurredAt,
          confirmation_summary: summary,
        })
        await expect(
          service.beginConfirmation({
            id: preview.id,
            digest_sha256: "a".repeat(64),
            preview_version: 1,
            actor_id: "user_second",
            occurred_at: new Date("2026-09-12T00:01:00.000Z"),
          }),
        ).resolves.toEqual({ mode: "replay", summary })
        expect(await service.listImportRuns()).toHaveLength(1)
      })

      it("fails closed for a mismatched or invalidated preview", async () => {
        const preview = await service.createPreviewSnapshot(previewInput())

        await expect(
          service.beginConfirmation({
            id: preview.id,
            digest_sha256: "b".repeat(64),
            preview_version: 1,
            actor_id: "user_confirmer",
            occurred_at: new Date(),
          }),
        ).rejects.toThrow(/digest/i)

        await service.invalidatePreview({
          id: preview.id,
          reason: "Current catalog no longer matches the reviewed preview",
        })
        await expect(
          service.beginConfirmation({
            id: preview.id,
            digest_sha256: "a".repeat(64),
            preview_version: 1,
            actor_id: "user_confirmer",
            occurred_at: new Date(),
          }),
        ).rejects.toThrow(/invalidated/i)
      })
    })
  },
})

jest.setTimeout(300_000)
