import type { CatalogFilterInput, CatalogImageDto } from "@esmaili/catalog-domain"
import {
  buildCatalogDiscoveryPage,
  projectPublicCatalogProduct,
  selectPublicRelatedCards,
  type CatalogProjectionSource,
} from "../public-projection"

const primaryImage: CatalogImageDto = {
  alt: "کرم مرطوب کننده لافارر",
  width: 960,
  height: 960,
  sources: [
    {
      src: "https://media.example.test/catalog/prod-a-960.avif",
      type: "image/avif",
      width: 960,
    },
    {
      src: "https://media.example.test/catalog/prod-a-960.webp",
      type: "image/webp",
      width: 960,
    },
  ],
}

const source = (
  overrides: Partial<CatalogProjectionSource> = {},
): CatalogProjectionSource => ({
  product: {
    id: "prod_a",
    handle: "lafarrerr-moisturizer",
    title: "کرم مرطوب کننده لافارر",
    status: "published",
    createdAt: "2026-09-01T10:00:00.000Z",
    profile: {
      factualReviewState: "reviewed",
      brand: {
        id: "brand_a",
        handle: "lafarrerr",
        name: "لافارر",
        isActive: true,
      },
      categories: [
        { id: "pcat_skin", handle: "skin-care", name: "مراقبت پوست" },
      ],
      concerns: [
        { id: "concern_dry", handle: "dryness", name: "خشکی" },
      ],
      attributes: [
        {
          code: "skin_type",
          value: "sensitive",
          label: "نوع پوست",
          displayValue: "حساس",
          isFilterable: true,
          rank: 0,
        },
      ],
    },
    variants: [
      {
        id: "variant_a",
        sku: "LAF-001",
        title: "۵۰ میلی لیتر",
        options: { size: "50ml" },
        manageInventory: true,
        allowBackorder: false,
        inventoryLevels: [{ stockedQuantity: 8, reservedQuantity: 1 }],
      },
    ],
  },
  images: [{ purpose: "primary", sortOrder: 0, image: primaryImage }],
  prices: [
    {
      productVariantId: "variant_a",
      stableSku: "LAF-001",
      sellingPriceToman: 480_000,
      pricingRuleStatus: "active",
      projectedIrrAmount: 4_800_000,
      importedValueToman: 320_000,
    },
  ],
  ...overrides,
})

const filters = (
  overrides: Partial<CatalogFilterInput> = {},
): CatalogFilterInput => ({
  sort: "newest",
  page: 1,
  pageSize: 24,
  ...overrides,
})

describe("public catalog projection", () => {
  it("projects only reviewed public fields and exact server price/availability", () => {
    const projection = projectPublicCatalogProduct(source())

    expect(projection).not.toBeNull()
    expect(projection?.card).toMatchObject({
      id: "prod_a",
      handle: "lafarrerr-moisturizer",
      brand: { handle: "lafarrerr", name: "لافارر" },
      concerns: [{ handle: "dryness", name: "خشکی" }],
      selectedVariant: {
        id: "variant_a",
        sku: "LAF-001",
        availability: "in_stock",
        price: {
          currency: "TOMAN",
          sellingPriceToman: 480_000,
          compareAtPriceToman: null,
        },
      },
    })
    expect(projection?.facts).toEqual([
      {
        label: "نوع پوست",
        value: "حساس",
        reviewState: "reviewed",
      },
    ])
    expect(JSON.stringify(projection)).not.toMatch(
      /imported|sourceUrl|permission|audit|reviewedBy/u,
    )
  })

  it.each([
    [
      "draft product",
      source({ product: { ...source().product, status: "draft" } }),
    ],
    ["missing approved primary media", source({ images: [] })],
    [
      "inactive brand",
      source({
        product: {
          ...source().product,
          profile: {
            ...source().product.profile,
            brand: { ...source().product.profile.brand, isActive: false },
          },
        },
      }),
    ],
    [
      "inactive pricing rule",
      source({
        prices: [
          { ...source().prices[0], pricingRuleStatus: "superseded" },
        ],
      }),
    ],
    [
      "price projection mismatch",
      source({
        prices: [{ ...source().prices[0], projectedIrrAmount: 4_799_999 }],
      }),
    ],
    ["missing valid variant price", source({ prices: [] })],
  ])("fails closed for a %s", (_name, candidate) => {
    expect(projectPublicCatalogProduct(candidate)).toBeNull()
  })

  it("lists a sold-out product with an out-of-stock selected variant", () => {
    const projection = projectPublicCatalogProduct(
      source({
        product: {
          ...source().product,
          variants: [
            {
              ...source().product.variants[0],
              inventoryLevels: [{ stockedQuantity: 2, reservedQuantity: 2 }],
            },
          ],
        },
      }),
    )

    expect(projection?.card.selectedVariant).toMatchObject({
      id: "variant_a",
      availability: "out_of_stock",
      price: { sellingPriceToman: 480_000 },
    })
    expect(projection?.variants.map((variant) => variant.availability)).toEqual([
      "out_of_stock",
    ])
  })

  it("prefers an available variant over a sold-out one for the card", () => {
    const projection = projectPublicCatalogProduct(
      source({
        product: {
          ...source().product,
          variants: [
            {
              ...source().product.variants[0],
              inventoryLevels: [{ stockedQuantity: 0, reservedQuantity: 0 }],
            },
            {
              ...source().product.variants[0],
              id: "variant_b",
              sku: "LAF-002",
              title: "۱۰۰ میلی لیتر",
              inventoryLevels: [{ stockedQuantity: 2, reservedQuantity: 0 }],
            },
          ],
        },
        prices: [
          source().prices[0],
          {
            ...source().prices[0],
            productVariantId: "variant_b",
            stableSku: "LAF-002",
          },
        ],
      }),
    )

    expect(projection?.card.selectedVariant).toMatchObject({
      id: "variant_b",
      availability: "low_stock",
    })
    expect(projection?.variants.map((variant) => variant.id)).toEqual([
      "variant_a",
      "variant_b",
    ])
  })

  it("keeps texture and scale images out of the gallery and names their kind", () => {
    const shot = (alt: string): CatalogImageDto => ({ ...primaryImage, alt })
    const projection = projectPublicCatalogProduct(
      source({
        images: [
          { purpose: "scale", sortOrder: 3, image: shot("scale") },
          { purpose: "gallery", sortOrder: 1, image: shot("side") },
          { purpose: "texture", sortOrder: 2, image: shot("texture") },
          { purpose: "primary", sortOrder: 0, image: shot("front") },
        ],
      }),
    )

    expect(projection?.gallery.map((image) => image.alt)).toEqual(["front", "side"])
    expect(
      projection?.textureScale.map((entry) => [entry.kind, entry.image.alt]),
    ).toEqual([
      ["texture", "texture"],
      ["scale", "scale"],
    ])
  })

  it("hides unreviewed factual attributes without hiding the valid product", () => {
    const projection = projectPublicCatalogProduct(
      source({
        product: {
          ...source().product,
          profile: {
            ...source().product.profile,
            factualReviewState: "source_recorded",
          },
        },
      }),
    )

    expect(projection?.facts).toEqual([])
  })
})

describe("catalog filtering, sorting, facets, and pagination", () => {
  const projection = (
    id: string,
    input: {
      brand?: string
      brandName?: string
      category?: string
      concern?: string
      price?: number
      createdAt?: string
      attribute?: string
    } = {},
  ) =>
    projectPublicCatalogProduct(
      source({
        product: {
          ...source().product,
          id,
          handle: id,
          title: `Product ${id}`,
          createdAt: input.createdAt ?? "2026-09-01T10:00:00.000Z",
          profile: {
            ...source().product.profile,
            brand: {
              ...source().product.profile.brand,
              id: `brand_${input.brand ?? "lafarrerr"}`,
              handle: input.brand ?? "lafarrerr",
              name: input.brandName ?? input.brand ?? "لافارر",
            },
            categories: [
              {
                id: `cat_${input.category ?? "skin-care"}`,
                handle: input.category ?? "skin-care",
                name: input.category ?? "مراقبت پوست",
              },
            ],
            concerns: [
              {
                id: `concern_${input.concern ?? "dryness"}`,
                handle: input.concern ?? "dryness",
                name: input.concern ?? "خشکی",
              },
            ],
            attributes: [
              {
                ...source().product.profile.attributes[0],
                value: input.attribute ?? "sensitive",
              },
            ],
          },
          variants: [
            {
              ...source().product.variants[0],
              id: `variant_${id}`,
              sku: `SKU-${id}`,
            },
          ],
        },
        prices: [
          {
            ...source().prices[0],
            productVariantId: `variant_${id}`,
            stableSku: `SKU-${id}`,
            sellingPriceToman: input.price ?? 480_000,
            projectedIrrAmount: (input.price ?? 480_000) * 10,
          },
        ],
      }),
    )!

  const products = [
    projection("prod_a", {
      brand: "lafarrerr",
      category: "skin-care",
      concern: "dryness",
      price: 480_000,
      createdAt: "2026-09-01T00:00:00.000Z",
    }),
    projection("prod_b", {
      brand: "cinere",
      category: "skin-care",
      concern: "sensitivity",
      price: 350_000,
      createdAt: "2026-09-03T00:00:00.000Z",
    }),
    projection("prod_c", {
      brand: "cinere",
      category: "hair-care",
      concern: "dryness",
      price: 620_000,
      createdAt: "2026-09-02T00:00:00.000Z",
      attribute: "dry",
    }),
  ]

  it("applies AND across filter dimensions and emits counts for the result set", () => {
    const page = buildCatalogDiscoveryPage({
      products,
      filters: filters({ brand: ["cinere"], category: ["skin-care"] }),
    })

    expect(page.products.map((item) => item.id)).toEqual(["prod_b"])
    expect(page.total).toBe(1)
    expect(page.facets).toEqual({
      brands: [{ handle: "cinere", name: "cinere", count: 1 }],
      categories: [{ handle: "skin-care", name: "skin-care", count: 1 }],
      concerns: [{ handle: "sensitivity", name: "sensitivity", count: 1 }],
      attributes: {
        skin_type: [{ value: "sensitive", label: "نوع پوست", count: 1 }],
      },
    })
  })

  it("sorts prices with a stable ID tie and paginates after filtering", () => {
    const page = buildCatalogDiscoveryPage({
      products: [
        ...products,
        projection("prod_d", { price: 480_000 }),
      ],
      filters: filters({ sort: "price_asc", page: 2, pageSize: 2 }),
    })

    expect(page.total).toBe(4)
    expect(page.pageCount).toBe(2)
    expect(page.products.map((item) => item.id)).toEqual(["prod_d", "prod_c"])
  })

  it("sorts relevance by score and then stable product ID", () => {
    const page = buildCatalogDiscoveryPage({
      products,
      filters: filters({ query: "کرم", sort: "relevance" }),
      relevanceByProductId: new Map([
        ["prod_c", 500],
        ["prod_b", 500],
      ]),
    })

    expect(page.products.map((item) => item.id)).toEqual([
      "prod_b",
      "prod_c",
    ])
  })

  const soldOut = (id: string) => {
    const base = projection(id, { createdAt: "2026-09-04T00:00:00.000Z" })
    return {
      ...base,
      card: {
        ...base.card,
        selectedVariant: {
          ...base.card.selectedVariant,
          availability: "out_of_stock" as const,
        },
      },
    }
  }

  it("lists sold-out products by default and hides them for the available filter", () => {
    const withSoldOut = [...products, soldOut("prod_d")]

    expect(
      buildCatalogDiscoveryPage({ products: withSoldOut, filters: filters() })
        .products.map((item) => item.id),
    ).toEqual(["prod_d", "prod_b", "prod_c", "prod_a"])
    expect(
      buildCatalogDiscoveryPage({
        products: withSoldOut,
        filters: filters({ availability: "available" }),
      }).products.map((item) => item.id),
    ).toEqual(["prod_b", "prod_c", "prod_a"])
  })

  it("fills related slots with available products only", () => {
    const current = projection("prod_x", { brand: "cinere", concern: "dryness" })
    const related = selectPublicRelatedCards(current, [
      current,
      soldOut("prod_a"),
      projection("prod_b", { brand: "other", concern: "dryness" }),
      projection("prod_c", { brand: "cinere", concern: "acne" }),
      soldOut("prod_d"),
    ])

    expect(related.samePurpose.map((card) => card.id)).toEqual(["prod_b"])
    expect(related.sameBrand?.id).toBe("prod_c")
  })

  it("returns bounded taxonomy suggestions separately from product results", () => {
    const page = buildCatalogDiscoveryPage({
      products,
      filters: filters({ query: "cinere", sort: "relevance" }),
      relevanceByProductId: new Map([
        ["prod_b", 100],
        ["prod_c", 100],
      ]),
    })

    expect(page.suggestions).toEqual({
      brands: [
        { kind: "brand", handle: "cinere", name: "cinere" },
      ],
      categories: [],
      concerns: [],
    })
  })
})
