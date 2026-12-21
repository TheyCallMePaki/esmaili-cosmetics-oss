import { createHash } from "node:crypto"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  createApiKeysWorkflow,
  createProductCategoriesWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  upsertVariantPricesWorkflow,
} from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { CATALOG_MODULE } from "../../src/modules/catalog"
import type CatalogModuleService from "../../src/modules/catalog/service"
import { CATALOG_MEDIA_MODULE } from "../../src/modules/catalog-media"
import type CatalogMediaModuleService from "../../src/modules/catalog-media/service"
import { CATALOG_PRICING_MODULE } from "../../src/modules/catalog-pricing"
import type CatalogPricingModuleService from "../../src/modules/catalog-pricing/service"
import { createReviewedCatalogAliasWorkflow } from "../../src/workflows/catalog/create-reviewed-alias"
import { rebuildCatalogSearchDocumentsWorkflow } from "../../src/workflows/catalog/rebuild-search-documents"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let activeRuleId: string | undefined

    const createStoreAccess = async (suffix: string) => {
      const container = getContainer()
      const {
        result: [salesChannel],
      } = await createSalesChannelsWorkflow(container).run({
        input: {
          salesChannelsData: [{ name: `Catalog channel ${suffix}` }],
        },
      })
      const {
        result: [apiKey],
      } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [
            {
              title: `Catalog key ${suffix}`,
              type: "publishable",
              created_by: "",
            },
          ],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: apiKey.id, add: [salesChannel.id] },
      })
      return {
        salesChannelId: salesChannel.id,
        headers: { "x-publishable-api-key": apiKey.token },
      }
    }

    const ensureActiveRule = async () => {
      if (activeRuleId) return activeRuleId
      const pricing = getContainer().resolve<CatalogPricingModuleService>(
        CATALOG_PRICING_MODULE,
      )
      const rule = await pricing.createPricingRuleVersions({
        version: 1,
        global_margin_basis_points: 0,
        rounding_direction: "nearest",
        rounding_quantum_toman: 1,
        created_by: "user_catalog_test",
      })
      await pricing.transitionRuleVersion({
        id: rule.id,
        expected_revision: 1,
        from_status: "draft",
        to_status: "active",
        actor_id: "user_catalog_test",
        occurred_at: new Date("2026-09-15T08:00:00.000Z"),
      })
      activeRuleId = rule.id
      return rule.id
    }

    const digest = (value: string) =>
      createHash("sha256").update(value).digest("hex")

    const approvePrimaryMedia = async (input: {
      productId: string
      variantId: string
      suffix: string
      approve: boolean
    }) => {
      const media = getContainer().resolve<CatalogMediaModuleService>(
        CATALOG_MEDIA_MODULE,
      )
      const original = digest(`original-${input.suffix}`)
      const master = digest(`master-${input.suffix}`)
      const asset = await media.createSourceRecord({
        product_id: input.productId,
        product_variant_id: input.variantId,
        purpose: "primary",
        alt_text: `تصویر اصلی ${input.suffix}`,
        sort_order: 0,
        source_type: "manufacturer",
        source_url: `https://manufacturer.example/${input.suffix}`,
        store_owned_reference: null,
        permission_basis: "Catalog test manufacturer permission",
        original_digest_sha256: original,
        packaging_match_checklist: {
          brand: true,
          product_name: true,
          variant_or_size: true,
          packaging_version: true,
        },
        actor_id: "user_catalog_media",
        recorded_at: new Date("2026-09-15T08:10:00.000Z"),
      })
      const directory = `catalog-media/${asset.id}/${master}`
      await media.completeProcessing({
        id: asset.id,
        expected_revision: 1,
        expected_original_digest_sha256: original,
        master_digest_sha256: master,
        master_storage_key: `${directory}/master.webp`,
        master_width: 640,
        master_height: 640,
        actor_id: "user_catalog_media",
        processed_at: new Date("2026-09-15T08:11:00.000Z"),
        derivatives: [
          {
            format: "avif",
            width: 320,
            height: 320,
            mime_type: "image/avif",
            byte_size: 1_024,
            digest_sha256: digest(`avif-${input.suffix}`),
            storage_key: `${directory}/320.avif`,
            master_digest_sha256: master,
          },
          {
            format: "webp",
            width: 320,
            height: 320,
            mime_type: "image/webp",
            byte_size: 1_100,
            digest_sha256: digest(`webp-${input.suffix}`),
            storage_key: `${directory}/320.webp`,
            master_digest_sha256: master,
          },
        ],
      })
      await media.submitForReview({
        id: asset.id,
        expected_revision: 2,
        expected_master_digest_sha256: master,
        actor_id: "user_catalog_media",
        submitted_at: new Date("2026-09-15T08:12:00.000Z"),
      })
      if (input.approve) {
        await media.approveReview({
          id: asset.id,
          expected_revision: 3,
          expected_master_digest_sha256: master,
          actor_id: "user_catalog_reviewer",
          approved_at: new Date("2026-09-15T08:13:00.000Z"),
        })
      }
    }

    const createCatalogProduct = async (input: {
      suffix: string
      title: string
      brandHandle: string
      brandName: string
      categoryHandle: string
      categoryName: string
      concernHandle: string
      concernName: string
      priceToman: number
      salesChannelId: string
      status?: "published" | "draft"
      available?: boolean
      approveMedia?: boolean
      alias?: string
    }) => {
      const container = getContainer()
      const productService = container.resolve(Modules.PRODUCT)
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const link = container.resolve(ContainerRegistrationKeys.LINK)
      const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE)
      const pricing = container.resolve<CatalogPricingModuleService>(
        CATALOG_PRICING_MODULE,
      )
      const brand = await catalog.createBrands({
        name: input.brandName,
        handle: `${input.brandHandle}-${input.suffix}`,
        rank: 0,
        is_active: true,
      })
      const concern = await catalog.createConcerns({
        name: input.concernName,
        handle: `${input.concernHandle}-${input.suffix}`,
        rank: 0,
        is_active: true,
      })
      const {
        result: [category],
      } = await createProductCategoriesWorkflow(container).run({
        input: {
          product_categories: [
            {
              name: input.categoryName,
              handle: `${input.categoryHandle}-${input.suffix}`,
              is_active: true,
            },
          ],
        },
      })
      const product = await productService.createProducts({
        title: input.title,
        handle: `catalog-${input.suffix}`,
        status: input.status ?? "published",
        category_ids: [category.id],
      })
      const variant = await productService.createProductVariants({
        product_id: product.id,
        title: "Default",
        sku: `CAT-${input.suffix.toUpperCase()}`,
        manage_inventory: input.available === false,
      })
      const profile = await catalog.createProductProfiles({
        brand_id: brand.id,
        factual_review_state: "reviewed",
        is_featured: false,
      })
      await catalog.createProductConcerns({
        product_profile_id: profile.id,
        concern_id: concern.id,
        rank: 0,
      })
      await catalog.createProductAttributes({
        product_profile_id: profile.id,
        code: "skin_type",
        value: "sensitive",
        label: "نوع پوست",
        display_value: "حساس",
        is_filterable: true,
        rank: 0,
      })
      await link.create({
        [CATALOG_MODULE]: { product_profile_id: profile.id },
        [Modules.PRODUCT]: { product_id: product.id },
      })
      await link.create({
        [Modules.PRODUCT]: { product_id: product.id },
        [Modules.SALES_CHANNEL]: {
          sales_channel_id: input.salesChannelId,
        },
      })
      await upsertVariantPricesWorkflow(container).run({
        input: {
          variantPrices: [
            {
              variant_id: variant.id,
              product_id: product.id,
              prices: [
                { amount: input.priceToman * 10, currency_code: "irr" },
              ],
            },
          ],
          previousVariantIds: [],
        },
      })
      await pricing.createVariantPriceSources({
        stable_sku: variant.sku!,
        product_id: product.id,
        product_variant_id: variant.id,
        imported_value_toman: Math.floor(input.priceToman * 0.7),
        selling_price_toman: input.priceToman,
        source_import_row_id: `improw_${input.suffix}`,
        pricing_rule_version_id: await ensureActiveRule(),
      })
      await approvePrimaryMedia({
        productId: product.id,
        variantId: variant.id,
        suffix: input.suffix,
        approve: input.approveMedia !== false,
      })
      if (input.alias) {
        await createReviewedCatalogAliasWorkflow(container).run({
          input: {
            target_type: "product",
            target_id: product.id,
            value: input.alias,
            reviewed_by: "user_catalog_reviewer",
            reviewed_at: new Date("2026-09-15T08:14:00.000Z"),
          },
        })
      }
      await rebuildCatalogSearchDocumentsWorkflow(container).run({
        input: {
          product_ids: [product.id],
          rebuilt_at: new Date("2026-09-15T08:15:00.000Z"),
        },
      })
      const { data } = await query.graph({
        entity: "product",
        fields: ["id", "categories.handle"],
        filters: { id: product.id },
      })
      return {
        product,
        variant,
        brandHandle: brand.handle,
        concernHandle: concern.handle,
        categoryHandle: (data[0] as any).categories[0].handle,
      }
    }

    describe("public catalog discovery", () => {
      it("requires scoped public access and returns bounded empty-safe responses", async () => {
        const withoutKey = await api
          .get("/store/catalog/products")
          .catch((error: any) => error.response)
        expect([400, 401]).toContain(withoutKey.status)

        const store = await createStoreAccess("empty")
        const listing = await api.get("/store/catalog/products", {
          headers: store.headers,
        })
        expect(listing.status).toBe(200)
        expect(listing.data).toEqual({
          products: [],
          total: 0,
          page: 1,
          pageSize: 24,
          pageCount: 0,
          facets: {
            brands: [],
            categories: [],
            concerns: [],
            attributes: {},
          },
          suggestions: {
            brands: [],
            categories: [],
            concerns: [],
          },
        })

        for (const path of ["brands", "categories", "concerns"]) {
          const response = await api.get(`/store/catalog/${path}`, {
            headers: store.headers,
          })
          expect(response.status).toBe(200)
          expect(response.data).toEqual({ [path]: [] })
        }

        for (const path of ["sale", "best-sellers"]) {
          const response = await api.get(`/store/catalog/${path}`, {
            headers: store.headers,
          })
          expect(response.status).toBe(200)
          expect(response.data).toEqual({
            products: [],
            total: 0,
            page: 1,
            pageSize: 24,
            pageCount: 0,
            facets: {
              brands: [],
              categories: [],
              concerns: [],
              attributes: {},
            },
            suggestions: {
              brands: [],
              categories: [],
              concerns: [],
            },
          })
        }

        const invalidRequests = await Promise.all(
          [
            "/store/catalog/products?page_size=49",
            "/store/catalog/products?unexpected=value",
            "/store/catalog/search",
          ].map((path) =>
            api
              .get(path, { headers: store.headers })
              .catch((error: any) => error.response),
          ),
        )
        expect(invalidRequests.map((response) => response.status)).toEqual([
          400, 400, 400,
        ])
      })

      it("searches exact reviewed Finglish and Persian text, lists sold-out products, and hides ineligible ones", async () => {
        const store = await createStoreAccess("discovery")
        const otherStore = await createStoreAccess("other")
        const cream = await createCatalogProduct({
          suffix: "cream",
          title: "کرم آبرسان لافارر",
          brandHandle: "lafarrerr",
          brandName: "لافارر",
          categoryHandle: "skin-care",
          categoryName: "مراقبت پوست",
          concernHandle: "dryness",
          concernName: "خشکی",
          priceToman: 480_000,
          salesChannelId: store.salesChannelId,
          alias: "lafarrerr moisturizer",
        })
        const shampoo = await createCatalogProduct({
          suffix: "shampoo",
          title: "شامپو ملایم سینره",
          brandHandle: "cinere",
          brandName: "سینره",
          categoryHandle: "hair-care",
          categoryName: "مراقبت مو",
          concernHandle: "sensitivity",
          concernName: "حساسیت",
          priceToman: 350_000,
          salesChannelId: store.salesChannelId,
        })
        const soldOut = await createCatalogProduct({
          suffix: "out",
          title: "کرم ناموجود",
          brandHandle: "out-brand",
          brandName: "ناموجود",
          categoryHandle: "skin-care-out",
          categoryName: "مراقبت پوست",
          concernHandle: "dryness-out",
          concernName: "خشکی",
          priceToman: 100_000,
          salesChannelId: store.salesChannelId,
          available: false,
        })
        await createCatalogProduct({
          suffix: "unapproved",
          title: "کرم تصویر تایید نشده",
          brandHandle: "unapproved-brand",
          brandName: "تایید نشده",
          categoryHandle: "skin-care-unapproved",
          categoryName: "مراقبت پوست",
          concernHandle: "dryness-unapproved",
          concernName: "خشکی",
          priceToman: 200_000,
          salesChannelId: store.salesChannelId,
          approveMedia: false,
        })
        await createCatalogProduct({
          suffix: "draft",
          title: "کرم پیش نویس",
          brandHandle: "draft-brand",
          brandName: "پیش نویس",
          categoryHandle: "skin-care-draft",
          categoryName: "مراقبت پوست",
          concernHandle: "dryness-draft",
          concernName: "خشکی",
          priceToman: 210_000,
          salesChannelId: store.salesChannelId,
          status: "draft",
        })
        await createCatalogProduct({
          suffix: "other-channel",
          title: "کرم کانال دیگر",
          brandHandle: "other-brand",
          brandName: "کانال دیگر",
          categoryHandle: "skin-care-other",
          categoryName: "مراقبت پوست",
          concernHandle: "dryness-other",
          concernName: "خشکی",
          priceToman: 220_000,
          salesChannelId: otherStore.salesChannelId,
        })

        const exactAlias = await api.get(
          "/store/catalog/search?q=lafarrerr%20moisturizer",
          { headers: store.headers },
        )
        expect(exactAlias.data.products.map((item: any) => item.id)).toEqual([
          cream.product.id,
        ])
        const partialAlias = await api.get(
          "/store/catalog/search?q=moisturizer",
          { headers: store.headers },
        )
        expect(partialAlias.data.total).toBe(0)
        const arabicVariants = await api.get(
          "/store/catalog/search?q=%D9%83%D8%B1%D9%85%20%D8%A2%D8%A8%D8%B1%D8%B3%D8%A7%D9%86",
          { headers: store.headers },
        )
        expect(arabicVariants.data.products.map((item: any) => item.id)).toEqual([
          cream.product.id,
        ])
        const injection = await api.get(
          "/store/catalog/search?q='%20OR%201%3D1%20--",
          { headers: store.headers },
        )
        expect(injection.data.total).toBe(0)

        const listing = await api.get(
          "/store/catalog/products?sort=price_asc&page_size=1",
          { headers: store.headers },
        )
        expect(listing.data).toMatchObject({
          total: 3,
          page: 1,
          pageSize: 1,
          pageCount: 3,
          products: [
            {
              id: soldOut.product.id,
              selectedVariant: { availability: "out_of_stock" },
            },
          ],
        })
        expect(listing.data.facets.brands.map((item: any) => item.handle)).toEqual(
          [shampoo.brandHandle, cream.brandHandle, soldOut.brandHandle].sort(),
        )
        const availableOnly = await api.get(
          "/store/catalog/products?sort=price_asc&page_size=1&availability=available",
          { headers: store.headers },
        )
        expect(availableOnly.data).toMatchObject({
          total: 2,
          pageCount: 2,
          products: [{ id: shampoo.product.id }],
        })
        expect(JSON.stringify(listing.data)).not.toMatch(
          /imported|permission|source_url|audit|reviewed_by|336000/u,
        )

        const filtered = await api.get(
          `/store/catalog/products?brand=${cream.brandHandle}&category=${cream.categoryHandle}&concern=${cream.concernHandle}`,
          { headers: store.headers },
        )
        expect(filtered.data.products.map((item: any) => item.id)).toEqual([
          cream.product.id,
        ])

        const brands = await api.get("/store/catalog/brands", {
          headers: store.headers,
        })
        expect(brands.data.brands.map((item: any) => item.handle)).toEqual(
          [shampoo.brandHandle, cream.brandHandle, soldOut.brandHandle].sort(),
        )

        const brandSearch = await api.get("/store/catalog/search?q=cinere", {
          headers: store.headers,
        })
        expect(brandSearch.data.suggestions).toEqual({
          brands: [
            {
              kind: "brand",
              handle: shampoo.brandHandle,
              name: "سینره",
            },
          ],
          categories: [],
          concerns: [],
        })

        const newArrivals = await api.get("/store/catalog/new-arrivals", {
          headers: store.headers,
        })
        expect(newArrivals.data.total).toBe(3)

        for (const path of ["sale", "best-sellers"]) {
          const response = await api.get(`/store/catalog/${path}`, {
            headers: store.headers,
          })
          expect(response.data).toMatchObject({ products: [], total: 0 })
        }

        const detail = await api.get(
          `/store/catalog/products/${cream.product.handle}`,
          { headers: store.headers },
        )
        expect(detail.data.product).toMatchObject({
          id: cream.product.id,
          handle: cream.product.handle,
          reviews: [],
          related: { samePurpose: [], sameBrand: null },
        })
        expect(JSON.stringify(detail.data)).not.toMatch(
          /imported|permission|source_url|audit|reviewed_by|336000/u,
        )

        const related = await api.get(
          `/store/catalog/products/${cream.product.handle}/related`,
          { headers: store.headers },
        )
        expect(related.data).toEqual({
          related: { samePurpose: [], sameBrand: null },
        })

        const missingDetail = await api
          .get("/store/catalog/products/not-a-product", {
            headers: store.headers,
          })
          .catch((error: any) => error.response)
        expect(missingDetail.status).toBe(404)
      })
    })
  },
})

jest.setTimeout(300_000)
