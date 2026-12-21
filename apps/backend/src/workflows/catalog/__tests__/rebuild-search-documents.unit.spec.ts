import { buildCatalogSearchDocumentInput } from "../rebuild-search-documents"

const product = {
  id: "prod_search",
  status: "published",
  title: "كرم  آبرسان",
  categories: [
    { id: "pcat_skin", name: "مراقبت‌ پوست" },
    { id: "pcat_face", name: "مراقبت صورت" },
  ],
  product_profile: {
    brand: { id: "brand_laf", name: "لافارر", is_active: true },
    product_concerns: [
      { concern: { id: "concern_dry", name: "خشكي", is_active: true } },
    ],
  },
}

const aliases = [
  {
    target_type: "product" as const,
    target_id: "prod_search",
    normalized_value: "lafarrerr moisturizer",
  },
  {
    target_type: "brand" as const,
    target_id: "brand_laf",
    normalized_value: "lafarer",
  },
  {
    target_type: "category" as const,
    target_id: "pcat_skin",
    normalized_value: "skin care",
  },
  {
    target_type: "concern" as const,
    target_id: "concern_dry",
    normalized_value: "khoshki",
  },
  {
    target_type: "brand" as const,
    target_id: "brand_other",
    normalized_value: "must not leak",
  },
]

describe("catalog search document rebuild input", () => {
  it("normalizes only public related fields and exact reviewed aliases", () => {
    expect(
      buildCatalogSearchDocumentInput({
        product,
        aliases,
        publishedAt: "2026-09-15T09:00:00.000Z",
      }),
    ).toMatchObject({
      product_id: "prod_search",
      normalized_title: "کرم آبرسان",
      normalized_brand: "لافارر",
      normalized_categories: ["مراقبت پوست", "مراقبت صورت"],
      normalized_concerns: ["خشکی"],
      reviewed_aliases: [
        "khoshki",
        "lafarer",
        "lafarrerr moisturizer",
        "skin care",
      ],
      published_at: new Date("2026-09-15T09:00:00.000Z"),
    })
    expect(
      buildCatalogSearchDocumentInput({
        product,
        aliases,
        publishedAt: "2026-09-15T09:00:00.000Z",
      })?.primary_tokens,
    ).toEqual([
      "آبرسان",
      "پوست",
      "خشکی",
      "صورت",
      "کرم",
      "لافارر",
      "مراقبت",
    ])
  })

  it("produces the same digest regardless of relation and alias ordering", () => {
    const first = buildCatalogSearchDocumentInput({
      product,
      aliases,
      publishedAt: "2026-09-15T09:00:00.000Z",
    })
    const second = buildCatalogSearchDocumentInput({
      product: {
        ...product,
        categories: [...product.categories].reverse(),
        product_profile: {
          ...product.product_profile,
          product_concerns: [
            ...product.product_profile.product_concerns,
          ].reverse(),
        },
      },
      aliases: [...aliases].reverse(),
      publishedAt: "2026-09-16T09:00:00.000Z",
    })

    expect(second?.source_digest).toBe(first?.source_digest)
  })

  it("returns no document for unpublished or incomplete taxonomy", () => {
    expect(
      buildCatalogSearchDocumentInput({
        product: { ...product, status: "draft" },
        aliases,
        publishedAt: "2026-09-15T09:00:00.000Z",
      }),
    ).toBeNull()
    expect(
      buildCatalogSearchDocumentInput({
        product: { ...product, product_profile: null },
        aliases,
        publishedAt: "2026-09-15T09:00:00.000Z",
      }),
    ).toBeNull()
  })
})
