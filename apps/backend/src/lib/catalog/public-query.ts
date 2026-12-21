import type {
  CatalogDiscoveryPageDto,
  CatalogFilterInput,
  CatalogProductDto,
} from "@esmaili/catalog-domain"
import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { CATALOG_MODULE } from "../../modules/catalog"
import type CatalogModuleService from "../../modules/catalog/service"
import { CATALOG_MEDIA_MODULE } from "../../modules/catalog-media"
import type CatalogMediaModuleService from "../../modules/catalog-media/service"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import { PRODUCT_REVIEW_MODULE } from "../../modules/product-review"
import type ProductReviewModuleService from "../../modules/product-review/service"
import {
  buildCatalogDiscoveryPage,
  projectPublicCatalogProduct,
  selectPublicRelatedCards,
  type CatalogProjectionSource,
} from "./public-projection"
import {
  rankCatalogSearchDocuments,
  type CatalogSearchDocumentView,
} from "./search-score"

export type CatalogTaxonomyKind = "brands" | "categories" | "concerns"

type ProductGraphRecord = {
  id: string
  title: string
  handle: string
  status: string
  created_at: Date | string
  categories?: Array<{ id: string; handle: string; name: string }>
  product_profile?: {
    factual_review_state: "draft" | "source_recorded" | "reviewed"
    is_featured?: boolean
    brand?: {
      id: string
      handle: string
      name: string
      is_active: boolean
    } | null
    product_concerns?: Array<{
      concern?: {
        id: string
        handle: string
        name: string
        is_active: boolean
      } | null
    }>
    attributes?: Array<{
      code: string
      value: string
      label: string
      display_value: string
      is_filterable: boolean
      rank: number
    }>
  } | null
  variants?: Array<{
    id: string
    sku?: string | null
    title: string
    manage_inventory?: boolean
    allow_backorder?: boolean
    options?: Array<{
      value?: string
      option?: { title?: string } | null
    }>
    inventory_items?: Array<{
      inventory?: {
        location_levels?: Array<{
          stocked_quantity?: number | string | null
          reserved_quantity?: number | string | null
        }>
      } | null
    }>
  }>
}

const publicMediaBaseUrl = () => {
  const backendUrl = process.env.MEDUSA_BACKEND_URL
  if (!backendUrl) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "MEDUSA_BACKEND_URL is required for public catalog media",
    )
  }
  return new URL("/", backendUrl).toString()
}

const numeric = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

const projectionSource = (input: {
  product: ProductGraphRecord
  images: Awaited<
    ReturnType<CatalogMediaModuleService["listApprovedPublicImages"]>
  >
  priceSources: any[]
  projectedPrices: Map<string, number>
}): CatalogProjectionSource | null => {
  const profile = input.product.product_profile
  const brand = profile?.brand
  if (!profile || !brand) return null

  return {
    product: {
      id: input.product.id,
      handle: input.product.handle,
      title: input.product.title,
      status: input.product.status,
      createdAt: new Date(input.product.created_at).toISOString(),
      profile: {
        factualReviewState: profile.factual_review_state,
        isFeatured: Boolean(profile.is_featured),
        brand: {
          id: brand.id,
          handle: brand.handle,
          name: brand.name,
          isActive: brand.is_active,
        },
        categories: (input.product.categories ?? []).map((category) => ({
          id: category.id,
          handle: category.handle,
          name: category.name,
        })),
        concerns: (profile.product_concerns ?? []).flatMap((entry) => {
          const concern = entry.concern
          return concern?.is_active
            ? [
                {
                  id: concern.id,
                  handle: concern.handle,
                  name: concern.name,
                },
              ]
            : []
        }),
        attributes: (profile.attributes ?? []).map((attribute) => ({
          code: attribute.code,
          value: attribute.value,
          label: attribute.label,
          displayValue: attribute.display_value,
          isFilterable: attribute.is_filterable,
          rank: attribute.rank,
        })),
      },
      variants: (input.product.variants ?? []).flatMap((variant) =>
        variant.sku
          ? [
              {
                id: variant.id,
                sku: variant.sku,
                title: variant.title,
                options: Object.fromEntries(
                  (variant.options ?? []).flatMap((option) =>
                    option.option?.title && option.value
                      ? [[option.option.title, option.value]]
                      : [],
                  ),
                ),
                manageInventory: Boolean(variant.manage_inventory),
                allowBackorder: Boolean(variant.allow_backorder),
                inventoryLevels: (variant.inventory_items ?? []).flatMap(
                  (link) =>
                    (link.inventory?.location_levels ?? []).map((level) => ({
                      stockedQuantity: level.stocked_quantity ?? 0,
                      reservedQuantity: level.reserved_quantity ?? 0,
                    })),
                ),
              },
            ]
          : [],
      ),
    },
    images: input.images,
    prices: input.priceSources.flatMap((source) => {
      const projectedIrrAmount = input.projectedPrices.get(
        source.product_variant_id,
      )
      return projectedIrrAmount === undefined
        ? []
        : [
            {
              productVariantId: source.product_variant_id,
              stableSku: source.stable_sku,
              sellingPriceToman: numeric(source.selling_price_toman),
              pricingRuleStatus: source.pricing_rule_version?.status ?? null,
              projectedIrrAmount,
            },
          ]
    }),
  }
}

const loadProjectedPrices = async (
  container: MedusaContainer,
  variantIds: string[],
) => {
  if (!variantIds.length) return new Map<string, number>()
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pricingService = container.resolve(Modules.PRICING)
  const { data } = await query.graph({
    entity: "product_variant_price_set",
    fields: ["variant_id", "price_set_id"],
    filters: { variant_id: variantIds },
    pagination: { take: variantIds.length },
  })
  const links = data as Array<{ variant_id: string; price_set_id: string }>
  const priceSetIds = [...new Set(links.map((link) => link.price_set_id))]
  const prices = priceSetIds.length
    ? await pricingService.listPrices(
        { price_set_id: priceSetIds, currency_code: "irr" },
        { take: Math.max(priceSetIds.length * 4, 100) },
      )
    : []
  const basePriceBySet = new Map<string, number>()
  const countsBySet = new Map<string, number>()
  for (const price of prices) {
    if (
      !price.price_set_id ||
      price.currency_code !== "irr" ||
      price.price_list ||
      price.min_quantity != null ||
      price.max_quantity != null
    ) {
      continue
    }
    countsBySet.set(
      price.price_set_id,
      (countsBySet.get(price.price_set_id) ?? 0) + 1,
    )
    basePriceBySet.set(price.price_set_id, numeric(price.amount))
  }
  return new Map(
    links.flatMap((link) =>
      countsBySet.get(link.price_set_id) === 1 &&
      Number.isSafeInteger(basePriceBySet.get(link.price_set_id))
        ? [[link.variant_id, basePriceBySet.get(link.price_set_id)!] as const]
        : [],
    ),
  )
}

const loadPublicProjections = async (
  container: MedusaContainer,
  salesChannelIds: readonly string[],
) => {
  if (!salesChannelIds.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "At least one sales channel is required",
    )
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const catalogPricing =
    container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
  const catalogMedia =
    container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
  const { data } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "handle",
      "status",
      "created_at",
      "categories.id",
      "categories.handle",
      "categories.name",
      "product_profile.factual_review_state",
      "product_profile.is_featured",
      "product_profile.brand.id",
      "product_profile.brand.handle",
      "product_profile.brand.name",
      "product_profile.brand.is_active",
      "product_profile.product_concerns.concern.id",
      "product_profile.product_concerns.concern.handle",
      "product_profile.product_concerns.concern.name",
      "product_profile.product_concerns.concern.is_active",
      "product_profile.attributes.code",
      "product_profile.attributes.value",
      "product_profile.attributes.label",
      "product_profile.attributes.display_value",
      "product_profile.attributes.is_filterable",
      "product_profile.attributes.rank",
      "variants.id",
      "variants.sku",
      "variants.title",
      "variants.manage_inventory",
      "variants.allow_backorder",
      "variants.options.value",
      "variants.options.option.title",
      "variants.inventory_items.inventory.location_levels.stocked_quantity",
      "variants.inventory_items.inventory.location_levels.reserved_quantity",
    ],
    filters: {
      status: "published",
      sales_channels: { id: [...salesChannelIds] },
    } as any,
    pagination: { take: 1_000 },
  })
  const products = data as ProductGraphRecord[]
  if (!products.length) return []
  const productIds = products.map((product) => product.id)
  const variantIds = products.flatMap((product) =>
    (product.variants ?? []).map((variant) => variant.id),
  )
  const [priceSources, projectedPrices, mediaByProduct] = await Promise.all([
    catalogPricing.listVariantPriceSources(
      { product_id: productIds },
      { relations: ["pricing_rule_version"], take: Math.max(variantIds.length, 1) },
    ),
    loadProjectedPrices(container, variantIds),
    Promise.all(
      productIds.map(async (productId) => [
        productId,
        await catalogMedia.listApprovedPublicImages({
          product_id: productId,
          public_base_url: publicMediaBaseUrl(),
        }),
      ] as const),
    ),
  ])
  const pricesByProduct = new Map<string, any[]>()
  for (const price of priceSources as any[]) {
    const values = pricesByProduct.get(price.product_id) ?? []
    values.push(price)
    pricesByProduct.set(price.product_id, values)
  }
  const images = new Map(mediaByProduct)

  return products.flatMap((product) => {
    const source = projectionSource({
      product,
      images: images.get(product.id) ?? [],
      priceSources: pricesByProduct.get(product.id) ?? [],
      projectedPrices,
    })
    if (!source) return []
    const projection = projectPublicCatalogProduct(source)
    return projection ? [projection] : []
  })
}

const loadSearchRanking = async (
  container: MedusaContainer,
  queryText: string | undefined,
  productIds: readonly string[],
) => {
  if (!queryText || !productIds.length) return undefined
  const catalog = container.resolve<CatalogModuleService>(CATALOG_MODULE)
  const documents = await catalog.listCatalogSearchDocuments(
    { product_id: [...productIds] },
    { take: Math.min(productIds.length, 1_000) },
  )
  const views: CatalogSearchDocumentView[] = documents.map((document) => ({
    productId: document.product_id,
    normalizedTitle: document.normalized_title,
    normalizedBrand: document.normalized_brand,
    normalizedCategories: document.normalized_categories as string[],
    normalizedConcerns: document.normalized_concerns as string[],
    primaryTokens: document.primary_tokens as string[],
    reviewedAliases: document.reviewed_aliases as string[],
  }))
  return new Map(
    rankCatalogSearchDocuments(queryText, views).map((match) => [
      match.productId,
      match.score,
    ]),
  )
}

export const listPublicCatalog = async (
  container: MedusaContainer,
  salesChannelIds: readonly string[],
  filters: CatalogFilterInput,
): Promise<CatalogDiscoveryPageDto> => {
  const products = await loadPublicProjections(container, salesChannelIds)
  const relevanceByProductId = await loadSearchRanking(
    container,
    filters.query,
    products.map((product) => product.card.id),
  )
  return buildCatalogDiscoveryPage({
    products,
    filters,
    relevanceByProductId,
  })
}

export const listPublicCatalogTaxonomy = async (
  container: MedusaContainer,
  salesChannelIds: readonly string[],
  kind: CatalogTaxonomyKind,
) => {
  const page = await listPublicCatalog(container, salesChannelIds, {
    sort: "newest",
    page: 1,
    pageSize: 48,
  })
  return page.facets[kind]
}

export const listEmptyPublicMerchandising = (
  filters: CatalogFilterInput,
): CatalogDiscoveryPageDto =>
  buildCatalogDiscoveryPage({ products: [], filters })

const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

export const getPublicCatalogProduct = async (
  container: MedusaContainer,
  salesChannelIds: readonly string[],
  handle: string,
): Promise<CatalogProductDto> => {
  if (!handle || handle.length > 128 || !HANDLE_PATTERN.test(handle)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product not found")
  }
  const products = await loadPublicProjections(container, salesChannelIds)
  const current = products.find((product) => product.card.handle === handle)
  if (!current) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product not found")
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const reviewService =
    container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "product_reviews.id"],
    filters: {
      id: current.card.id,
      status: "published",
      sales_channels: { id: [...salesChannelIds] },
    } as any,
    pagination: { take: 1 },
  })
  const product = data[0] as
    | { product_reviews?: Array<{ id: string }> }
    | undefined
  if (!product) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product not found")
  }
  const reviews = await reviewService.listApprovedPublicReviews(
    (product.product_reviews ?? []).map((review) => review.id),
  )

  return {
    ...current.card,
    gallery: current.gallery,
    textureScale: current.textureScale,
    variants: current.variants,
    facts: current.facts,
    reviews,
    related: selectPublicRelatedCards(current, products),
  }
}

export const getPublicCatalogRelated = async (
  container: MedusaContainer,
  salesChannelIds: readonly string[],
  handle: string,
) => (await getPublicCatalogProduct(container, salesChannelIds, handle)).related
