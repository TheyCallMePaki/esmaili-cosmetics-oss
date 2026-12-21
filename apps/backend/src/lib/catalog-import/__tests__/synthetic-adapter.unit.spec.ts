import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { syntheticCatalogImportAdapter } from "../synthetic-adapter"

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)

describe("synthetic-v1 catalog adapter", () => {
  it("inspects the checked-in valid fixture with an explicit synthetic label", () => {
    const fixture = readFileSync(
      resolve(process.cwd(), "test-fixtures/catalog/synthetic-valid.csv"),
    )
    const inspected = syntheticCatalogImportAdapter.inspect(fixture)

    expect(syntheticCatalogImportAdapter.id).toBe("synthetic-v1")
    expect(inspected).toMatchObject({
      adapterId: "synthetic-v1",
      rowCount: 2,
    })
    expect(inspected.digestSha256).toMatch(/^[a-f0-9]{64}$/)
  })

  it.each([
    ["missing", "sku,title,stock\nA-1,Cream,1\n"],
    ["extra", "sku,title,imported_value_toman,stock,price\nA-1,Cream,1000,1,2\n"],
    ["reordered", "title,sku,imported_value_toman,stock\nCream,A-1,1000,1\n"],
  ])("rejects %s headers", (_label, input) => {
    expect(() => syntheticCatalogImportAdapter.inspect(bytes(input))).toThrow(
      /exact headers/i,
    )
  })

  it("normalizes a valid row and retains safe original values", () => {
    expect(
      syntheticCatalogImportAdapter.mapRow(
        {
          sku: "  ａｒｄｅｎｅ-01  ",
          title: "  کرم مرطوب کننده  ",
          imported_value_toman: "125000",
          stock: "12",
        },
        2,
      ),
    ).toEqual({
      accepted: true,
      rowNumber: 2,
      row: {
        stableSku: "ARDENE-01",
        title: "کرم مرطوب کننده",
        importedValueToman: 125_000,
        stock: 12,
      },
      original: {
        sku: "  ａｒｄｅｎｅ-01  ",
        title: "  کرم مرطوب کننده  ",
        imported_value_toman: "125000",
        stock: "12",
      },
    })
  })

  it("returns exact field rejection codes without executing spreadsheet content", () => {
    const rejected = syntheticCatalogImportAdapter.mapRow(
      {
        sku: "bad sku",
        title: "=HYPERLINK(\"https://invalid.example\")",
        imported_value_toman: "12.5",
        stock: "-1",
      },
      9,
    )

    expect(rejected).toMatchObject({
      accepted: false,
      rowNumber: 9,
      rejections: [
        { field: "sku", code: "SKU_INVALID" },
        {
          field: "imported_value_toman",
          code: "IMPORTED_VALUE_TOMAN_INVALID",
        },
        { field: "stock", code: "STOCK_INVALID" },
      ],
    })
    expect(rejected.original.title).toBe(
      "=HYPERLINK(\"https://invalid.example\")",
    )
  })
})
