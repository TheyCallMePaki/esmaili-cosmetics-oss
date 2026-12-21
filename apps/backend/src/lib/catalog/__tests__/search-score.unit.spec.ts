import {
  rankCatalogSearchDocuments,
  scoreCatalogSearchDocument,
  type CatalogSearchDocumentView,
} from "../search-score"

const document = (
  productId: string,
  overrides: Partial<CatalogSearchDocumentView> = {},
): CatalogSearchDocumentView => ({
  productId,
  normalizedTitle: "کرم مرطوب کننده",
  normalizedBrand: "لافارر",
  normalizedCategories: ["مراقبت پوست"],
  normalizedConcerns: ["خشکی"],
  primaryTokens: [
    "کرم",
    "مرطوب",
    "کننده",
    "لافارر",
    "مراقبت",
    "پوست",
    "خشکی",
  ],
  reviewedAliases: ["lafarrerr moisturizer", "کرم آبرسان لافارر"],
  ...overrides,
})

describe("catalog search scoring", () => {
  it("matches Persian text written with Arabic code-point variants", () => {
    const score = scoreCatalogSearchDocument("كرم مرطوب كننده", document("prod_1"))

    expect(score).toEqual(expect.any(Number))
    expect(score).toBeGreaterThan(0)
  })

  it("accepts a reviewed Finglish alias only as an exact normalized phrase", () => {
    expect(
      scoreCatalogSearchDocument(
        "  LAFARRERR   Moisturizer  ",
        document("prod_1"),
      ),
    ).toBeGreaterThan(0)
    expect(
      scoreCatalogSearchDocument("lafarrerr", document("prod_1")),
    ).toBeNull()
    expect(
      scoreCatalogSearchDocument("moisturizer", document("prod_1")),
    ).toBeNull()
  })

  it("rejects a query when even one normalized token is unrelated", () => {
    expect(
      scoreCatalogSearchDocument("کرم نامرتبط", document("prod_1")),
    ).toBeNull()
  })

  it("orders equal relevance scores by stable product ID", () => {
    const ranked = rankCatalogSearchDocuments("خشکی", [
      document("prod_z"),
      document("prod_a"),
      document("prod_m"),
    ])

    expect(ranked.map((match) => match.productId)).toEqual([
      "prod_a",
      "prod_m",
      "prod_z",
    ])
    expect(new Set(ranked.map((match) => match.score))).toHaveProperty("size", 1)
  })
})
