import type {
  CatalogImportPreviewPersistence,
  CurrentCatalogReader,
} from "../preview"
import { createCatalogImportPreview } from "../preview"
import { syntheticCatalogImportAdapter } from "../synthetic-adapter"

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)

describe("catalog import preview", () => {
  it("classifies deterministic field diffs and persists an immutable snapshot input", async () => {
    const reader: CurrentCatalogReader = {
      listCurrentCatalog: jest.fn().mockResolvedValue([
        {
          stableSku: "CURRENT-UNCHANGED",
          title: "Unchanged",
          importedValueToman: 100_000,
          stock: 2,
        },
        {
          stableSku: "CURRENT-CHANGED",
          title: "Old title",
          importedValueToman: 200_000,
          stock: 5,
        },
        {
          stableSku: "CURRENT-MISSING",
          title: "Missing from file",
          importedValueToman: 300_000,
          stock: 1,
        },
      ]),
    }
    const persistence: CatalogImportPreviewPersistence = {
      createPreviewSnapshot: jest.fn().mockResolvedValue({ id: "irun_preview_1" }),
    }
    const inputBytes = bytes(
      [
        "sku,title,imported_value_toman,stock",
        "CURRENT-UNCHANGED,Unchanged,100000,2",
        "current-changed,New title,250000,5",
        "NEW-ONE,Brand new,50000,4",
        "DUPLICATE-1,First duplicate,10000,1",
        "duplicate-1,Second duplicate,11000,2",
        "BAD SKU,Rejected,12.5,-1",
        "",
      ].join("\n"),
    )

    const preview = await createCatalogImportPreview({
      adapter: syntheticCatalogImportAdapter,
      bytes: inputBytes,
      fileName: "catalog.csv",
      mediaType: "text/csv",
      createdBy: "user_importer",
      currentCatalogReader: reader,
      persistence,
    })

    expect(preview).toMatchObject({
      runId: "irun_preview_1",
      adapterId: "synthetic-v1",
      previewVersion: 1,
      byteCount: inputBytes.byteLength,
      summary: {
        totalRows: 6,
        newCount: 1,
        changedCount: 1,
        unchangedCount: 1,
        warningCount: 1,
        rejectedCount: 3,
        warnings: [
          {
            code: "MISSING_CURRENT_SKU",
            sku: "CURRENT-MISSING",
          },
        ],
      },
    })
    expect(preview.digestSha256).toMatch(/^[a-f0-9]{64}$/)

    expect(preview.rows.find((row) => row.sku === "CURRENT-UNCHANGED")).toMatchObject({
      rowNumber: 2,
      state: "unchanged",
      differences: [],
      rejectionCodes: [],
    })
    expect(preview.rows.find((row) => row.sku === "CURRENT-CHANGED")).toMatchObject({
      rowNumber: 3,
      state: "changed",
      differences: [
        { field: "title", before: "Old title", after: "New title" },
        {
          field: "imported_value_toman",
          before: 200_000,
          after: 250_000,
        },
      ],
    })
    expect(preview.rows.find((row) => row.sku === "NEW-ONE")).toMatchObject({
      state: "new",
      differences: [
        { field: "title", before: null, after: "Brand new" },
        { field: "imported_value_toman", before: null, after: 50_000 },
        { field: "stock", before: null, after: 4 },
      ],
    })

    const duplicateRows = preview.rows.filter((row) => row.sku === "DUPLICATE-1")
    expect(duplicateRows).toHaveLength(2)
    expect(duplicateRows).toEqual([
      expect.objectContaining({
        state: "rejected",
        rejectionCodes: ["DUPLICATE_SKU"],
      }),
      expect.objectContaining({
        state: "rejected",
        rejectionCodes: ["DUPLICATE_SKU"],
      }),
    ])
    expect(preview.rows[5]).toMatchObject({
      rowNumber: 7,
      sku: null,
      state: "rejected",
      rejectionCodes: [
        "SKU_INVALID",
        "IMPORTED_VALUE_TOMAN_INVALID",
        "STOCK_INVALID",
      ],
    })
    expect(preview.rows).toHaveLength(6)
    expect(preview.rows.some((row) => row.state === "warning")).toBe(false)

    expect(reader.listCurrentCatalog).toHaveBeenCalledTimes(1)
    expect(persistence.createPreviewSnapshot).toHaveBeenCalledTimes(1)
    const persisted = (persistence.createPreviewSnapshot as jest.Mock).mock.calls[0][0]
    expect(persisted).toMatchObject({
      adapterId: "synthetic-v1",
      digestSha256: preview.digestSha256,
      createdBy: "user_importer",
      rows: expect.arrayContaining([
        expect.objectContaining({ rowNumber: 2, state: "unchanged" }),
        expect.objectContaining({ rowNumber: 3, state: "changed" }),
      ]),
    })
    expect(persisted).not.toHaveProperty("bytes")
  })

  it("rejects duplicate normalized SKUs even when another field is invalid", async () => {
    const persistence: CatalogImportPreviewPersistence = {
      createPreviewSnapshot: jest.fn().mockResolvedValue({ id: "irun_preview_2" }),
    }
    const preview = await createCatalogImportPreview({
      adapter: syntheticCatalogImportAdapter,
      bytes: bytes(
        "sku,title,imported_value_toman,stock\nDUP-1,Valid,1000,1\ndup-1,Invalid,not-money,2\n",
      ),
      fileName: "duplicates.csv",
      mediaType: "text/csv",
      createdBy: "user_importer",
      currentCatalogReader: { listCurrentCatalog: async () => [] },
      persistence,
    })

    expect(preview.rows).toEqual([
      expect.objectContaining({
        state: "rejected",
        rejectionCodes: ["DUPLICATE_SKU"],
      }),
      expect.objectContaining({
        state: "rejected",
        rejectionCodes: ["IMPORTED_VALUE_TOMAN_INVALID", "DUPLICATE_SKU"],
      }),
    ])
  })
})
