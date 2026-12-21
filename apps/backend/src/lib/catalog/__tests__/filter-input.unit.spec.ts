import { MedusaError } from "@medusajs/framework/utils"
import {
  MAX_CATALOG_FACETS_PER_FILTER,
  MAX_CATALOG_PAGE_SIZE,
  MAX_CATALOG_QUERY_CODE_POINTS,
  parseCatalogFilterInput,
} from "../filter-input"

describe("public catalog filter input", () => {
  it("parses the allowlisted query envelope into typed filters", () => {
    expect(
      parseCatalogFilterInput({
        q: "  کرم مرطوب کننده  ",
        category: ["skin-care", "face-care"],
        brand: "lafarrerr",
        concern: "dryness",
        attribute: ["skin_type:sensitive", "texture:gel"],
        min_price: "100000",
        max_price: "900000",
        availability: "in_stock",
        sort: "price_asc",
        page: "2",
        page_size: "12",
      }),
    ).toEqual({
      query: "کرم مرطوب کننده",
      category: ["skin-care", "face-care"],
      brand: ["lafarrerr"],
      concern: ["dryness"],
      attributes: {
        skin_type: ["sensitive"],
        texture: ["gel"],
      },
      minimumPriceToman: 100000,
      maximumPriceToman: 900000,
      availability: "in_stock",
      sort: "price_asc",
      page: 2,
      pageSize: 12,
    })
  })

  it("accepts the available-only availability filter", () => {
    expect(parseCatalogFilterInput({ availability: "available" })).toMatchObject({
      availability: "available",
    })
    expect(() => parseCatalogFilterInput({ availability: "any" })).toThrow(
      MedusaError,
    )
  })

  it("defaults pagination and chooses relevance only for a search query", () => {
    expect(parseCatalogFilterInput({})).toMatchObject({
      sort: "newest",
      page: 1,
      pageSize: 24,
    })
    expect(parseCatalogFilterInput({ q: "آبرسان" })).toMatchObject({
      sort: "relevance",
      page: 1,
      pageSize: 24,
    })
  })

  it.each([
    [{ unexpected: "value" }, "unsupported"],
    [
      { q: "ک".repeat(MAX_CATALOG_QUERY_CODE_POINTS + 1) },
      "too long",
    ],
    [{ page_size: String(MAX_CATALOG_PAGE_SIZE + 1) }, "page_size"],
    [{ sort: "popular" }, "sort"],
    [{ page: "0" }, "page"],
    [{ min_price: "1.5" }, "min_price"],
    [{ min_price: "200", max_price: "100" }, "price range"],
    [{ brand: "bad handle!" }, "brand"],
    [{ attribute: "skin_type" }, "attribute"],
  ] as const)("rejects an unsafe or unsupported envelope: %j", (input, message) => {
    expect(() => parseCatalogFilterInput(input)).toThrow(
      expect.objectContaining({
        type: MedusaError.Types.INVALID_DATA,
        message: expect.stringContaining(message),
      }),
    )
  })

  it("rejects a facet list beyond the fixed per-filter cap", () => {
    expect(() =>
      parseCatalogFilterInput({
        concern: Array.from(
          { length: MAX_CATALOG_FACETS_PER_FILTER + 1 },
          (_, index) => `concern-${index}`,
        ),
      }),
    ).toThrow(expect.objectContaining({ type: MedusaError.Types.INVALID_DATA }))
  })
})
