import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { CATALOG_MEDIA_MODULE } from "../../../modules/catalog-media"
import { CATALOG_PRICING_MODULE } from "../../../modules/catalog-pricing"
import { CATALOG_MODULE } from "../../../modules/catalog"
import { listPublicCatalog } from "../public-query"

const image = {
  alt: "کرم آبرسان",
  width: 640,
  height: 640,
  sources: [
    {
      src: "https://media.example.test/catalog/cream.avif",
      type: "image/avif" as const,
      width: 640,
    },
    {
      src: "https://media.example.test/catalog/cream.webp",
      type: "image/webp" as const,
      width: 640,
    },
  ],
}

describe("Medusa public catalog query", () => {
  it("joins scoped commerce facts with reviewed search and media projections", async () => {
    const graph = jest.fn(async (request: any) => {
      if (request.entity === "product_variant_price_set") {
        return {
          data: [{ variant_id: "variant_a", price_set_id: "pset_a" }],
        }
      }
      return {
        data: [
          {
            id: "prod_a",
            title: "کرم آبرسان",
            handle: "hydrating-cream",
            status: "published",
            created_at: new Date("2026-09-15T10:00:00.000Z"),
            categories: [
              {
                id: "pcat_skin",
                handle: "skin-care",
                name: "مراقبت پوست",
              },
            ],
            product_profile: {
              factual_review_state: "reviewed",
              brand: {
                id: "brand_laf",
                handle: "lafarrerr",
                name: "لافارر",
                is_active: true,
              },
              product_concerns: [
                {
                  concern: {
                    id: "concern_dry",
                    handle: "dryness",
                    name: "خشکی",
                    is_active: true,
                  },
                },
              ],
              attributes: [
                {
                  code: "skin_type",
                  value: "sensitive",
                  label: "نوع پوست",
                  display_value: "حساس",
                  is_filterable: true,
                  rank: 0,
                },
              ],
            },
            variants: [
              {
                id: "variant_a",
                sku: "SKU-A",
                title: "۵۰ میلی لیتر",
                manage_inventory: false,
                allow_backorder: false,
                options: [],
                inventory_items: [],
              },
            ],
          },
        ],
      }
    })
    const listApprovedPublicImages = jest.fn().mockResolvedValue([
      { assetId: "media_a", purpose: "primary", sortOrder: 0, image },
    ])
    const services: Record<string, unknown> = {
      [ContainerRegistrationKeys.QUERY]: { graph },
      [Modules.PRICING]: {
        listPrices: jest.fn().mockResolvedValue([
          {
            id: "price_a",
            price_set_id: "pset_a",
            currency_code: "irr",
            amount: 4_800_000,
            min_quantity: null,
            max_quantity: null,
          },
        ]),
      },
      [CATALOG_MODULE]: {
        listCatalogSearchDocuments: jest.fn().mockResolvedValue([
          {
            product_id: "prod_a",
            normalized_title: "کرم آبرسان",
            normalized_brand: "لافارر",
            normalized_categories: ["مراقبت پوست"],
            normalized_concerns: ["خشکی"],
            primary_tokens: [
              "آبرسان",
              "خشکی",
              "کرم",
              "لافارر",
              "مراقبت",
              "پوست",
            ],
            reviewed_aliases: ["lafarrerr moisturizer"],
          },
        ]),
      },
      [CATALOG_PRICING_MODULE]: {
        listVariantPriceSources: jest.fn().mockResolvedValue([
          {
            product_id: "prod_a",
            product_variant_id: "variant_a",
            stable_sku: "SKU-A",
            imported_value_toman: 320_000,
            selling_price_toman: 480_000,
            pricing_rule_version: { status: "active" },
          },
        ]),
      },
      [CATALOG_MEDIA_MODULE]: {
        listApprovedPublicImages,
      },
    }
    const container = {
      resolve: jest.fn((name: string) => services[name]),
    } as any

    const result = await listPublicCatalog(container, ["sc_store"], {
      query: "lafarrerr moisturizer",
      sort: "relevance",
      page: 1,
      pageSize: 24,
    })

    expect(result.products).toEqual([
      expect.objectContaining({
        id: "prod_a",
        handle: "hydrating-cream",
        selectedVariant: expect.objectContaining({
          id: "variant_a",
          price: expect.objectContaining({ sellingPriceToman: 480_000 }),
        }),
      }),
    ])
    expect(result.total).toBe(1)
    expect(graph).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "product",
        filters: {
          status: "published",
          sales_channels: { id: ["sc_store"] },
        },
        pagination: { take: 1_000 },
      }),
    )
    expect(listApprovedPublicImages).toHaveBeenCalledWith({
      product_id: "prod_a",
      public_base_url: "http://localhost:9000/",
    })
    expect(JSON.stringify(result)).not.toMatch(/320000|imported_value/u)
  })
})
