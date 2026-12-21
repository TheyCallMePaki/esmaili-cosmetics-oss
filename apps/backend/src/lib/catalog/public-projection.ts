import type {
  AvailabilityState,
  CatalogCardDto,
  CatalogDiscoveryPageDto,
  CatalogFilterInput,
  CatalogImageDto,
  CatalogSuggestionDto,
  CatalogTextureScaleDto,
  CatalogVariantDto,
} from "@esmaili/catalog-domain"
import {
  asToman,
  normalizeSearchText,
  tomanToIrr,
} from "@esmaili/catalog-domain"
import { selectRelatedProducts } from "./related-products"

type TaxonomyValue = Readonly<{
  id: string
  handle: string
  name: string
}>

type AttributeValue = Readonly<{
  code: string
  value: string
  label: string
  displayValue: string
  isFilterable: boolean
  rank: number
}>

type InventoryLevel = Readonly<{
  stockedQuantity: number | string
  reservedQuantity: number | string
}>

type ProjectionVariant = Readonly<{
  id: string
  sku: string
  title: string
  options: Readonly<Record<string, string>>
  manageInventory: boolean
  allowBackorder: boolean
  inventoryLevels: readonly InventoryLevel[]
}>

export type CatalogProjectionSource = Readonly<{
  product: Readonly<{
    id: string
    handle: string
    title: string
    status: string
    createdAt: string
    profile: Readonly<{
      factualReviewState: "draft" | "source_recorded" | "reviewed"
      isFeatured?: boolean
      brand: TaxonomyValue & Readonly<{ isActive: boolean }>
      categories: readonly TaxonomyValue[]
      concerns: readonly TaxonomyValue[]
      attributes: readonly AttributeValue[]
    }>
    variants: readonly ProjectionVariant[]
  }>
  images: readonly Readonly<{
    purpose: "primary" | "gallery" | "texture" | "scale"
    sortOrder: number
    image: CatalogImageDto
  }>[]
  prices: readonly Readonly<{
    productVariantId: string
    stableSku: string
    sellingPriceToman: number
    pricingRuleStatus: string | null
    projectedIrrAmount: number
    importedValueToman?: number
  }>[]
}>

type FilterAttribute = Readonly<{
  value: string
  label: string
}>

export type PublicCatalogProjection = Readonly<{
  card: CatalogCardDto
  gallery: readonly CatalogImageDto[]
  textureScale: readonly CatalogTextureScaleDto[]
  variants: readonly CatalogVariantDto[]
  facts: readonly Readonly<{
    label: string
    value: string
    reviewState: "reviewed"
  }>[]
  filterData: Readonly<{
    createdAt: string
    isFeatured: boolean
    brandId: string
    purposeIds: readonly string[]
    brand: Readonly<{ handle: string; name: string }>
    categories: readonly Readonly<{ handle: string; name: string }>[]
    concerns: readonly Readonly<{ handle: string; name: string }>[]
    attributes: Readonly<Record<string, readonly FilterAttribute[]>>
  }>
}>

const availabilityFor = (variant: ProjectionVariant): AvailabilityState => {
  if (!variant.manageInventory || variant.allowBackorder) return "in_stock"
  const available = variant.inventoryLevels.reduce(
    (total, level) =>
      total + Number(level.stockedQuantity) - Number(level.reservedQuantity),
    0,
  )
  if (!Number.isFinite(available) || available <= 0) return "out_of_stock"
  return available <= 3 ? "low_stock" : "in_stock"
}

const validCreatedAt = (value: string) => {
  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString()
}

const toVariant = (
  variant: ProjectionVariant,
  price: CatalogProjectionSource["prices"][number],
): CatalogVariantDto | null => {
  if (
    !variant.id ||
    !variant.sku ||
    price.productVariantId !== variant.id ||
    price.stableSku !== variant.sku ||
    price.pricingRuleStatus !== "active"
  ) {
    return null
  }

  try {
    const sellingPriceToman = asToman(price.sellingPriceToman)
    if (tomanToIrr(sellingPriceToman) !== price.projectedIrrAmount) return null
    return {
      id: variant.id,
      sku: variant.sku,
      title: variant.title,
      options: { ...variant.options },
      price: {
        currency: "TOMAN",
        sellingPriceToman,
        compareAtPriceToman: null,
      },
      availability: availabilityFor(variant),
    }
  } catch {
    return null
  }
}

const groupFilterAttributes = (
  attributes: readonly AttributeValue[],
): Readonly<Record<string, readonly FilterAttribute[]>> => {
  const grouped = new Map<string, Map<string, FilterAttribute>>()
  for (const attribute of attributes) {
    if (!attribute.isFilterable) continue
    const values = grouped.get(attribute.code) ?? new Map<string, FilterAttribute>()
    values.set(attribute.value, {
      value: attribute.value,
      label: attribute.label,
    })
    grouped.set(attribute.code, values)
  }
  return Object.fromEntries(
    [...grouped.entries()].map(([code, values]) => [
      code,
      [...values.values()].sort((left, right) =>
        left.value.localeCompare(right.value),
      ),
    ]),
  )
}

export const projectPublicCatalogProduct = (
  source: CatalogProjectionSource,
): PublicCatalogProjection | null => {
  const { product } = source
  const createdAt = validCreatedAt(product.createdAt)
  if (
    product.status !== "published" ||
    !product.id ||
    !product.handle ||
    !product.title ||
    !createdAt ||
    !product.profile?.brand?.isActive
  ) {
    return null
  }

  const images = [...source.images].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder ||
      left.purpose.localeCompare(right.purpose),
  )
  const primaryImage = images.find((entry) => entry.purpose === "primary")
  if (!primaryImage) return null

  const priceByVariant = new Map(
    source.prices.map((price) => [price.productVariantId, price]),
  )
  const variants = product.variants
    .flatMap((variant) => {
      const price = priceByVariant.get(variant.id)
      if (!price) return []
      const projected = toVariant(variant, price)
      return projected ? [projected] : []
    })
    .sort((left, right) => left.id.localeCompare(right.id))
  // A sold-out product stays listed (muted) with its first priced variant, so
  // shoppers can still find it; an available variant is preferred for the card.
  const selectedVariant =
    variants.find((variant) => variant.availability !== "out_of_stock") ??
    variants[0]
  if (!selectedVariant) return null

  const brand = {
    handle: product.profile.brand.handle,
    name: product.profile.brand.name,
  }
  const concerns = product.profile.concerns.map(({ handle, name }) => ({
    handle,
    name,
  }))
  const card: CatalogCardDto = {
    id: product.id,
    handle: product.handle,
    title: product.title,
    brand,
    concerns,
    primaryImage: primaryImage.image,
    selectedVariant,
  }
  const reviewedFacts =
    product.profile.factualReviewState === "reviewed"
      ? [...product.profile.attributes]
          .sort(
            (left, right) =>
              left.rank - right.rank || left.code.localeCompare(right.code),
          )
          .map((attribute) => ({
            label: attribute.label,
            value: attribute.displayValue,
            reviewState: "reviewed" as const,
          }))
      : []

  return {
    card,
    gallery: images
      .filter((entry) => entry.purpose === "primary" || entry.purpose === "gallery")
      .map((entry) => entry.image),
    textureScale: images.flatMap((entry) =>
      entry.purpose === "texture" || entry.purpose === "scale"
        ? [{ kind: entry.purpose, image: entry.image }]
        : [],
    ),
    variants,
    facts: reviewedFacts,
    filterData: {
      createdAt,
      isFeatured: Boolean(product.profile.isFeatured),
      brandId: product.profile.brand.id,
      purposeIds: product.profile.concerns.map(({ id }) => id),
      brand,
      categories: product.profile.categories.map(({ handle, name }) => ({
        handle,
        name,
      })),
      concerns,
      attributes: groupFilterAttributes(product.profile.attributes),
    },
  }
}

const intersects = (wanted: readonly string[] | undefined, actual: readonly string[]) =>
  !wanted?.length || wanted.some((value) => actual.includes(value))

const matchesAttributes = (
  wanted: Readonly<Record<string, readonly string[]>> | undefined,
  actual: Readonly<Record<string, readonly FilterAttribute[]>>,
) =>
  !wanted ||
  Object.entries(wanted).every(([code, values]) => {
    const actualValues = actual[code]?.map((entry) => entry.value) ?? []
    return values.some((value) => actualValues.includes(value))
  })

const matchesAvailability = (
  wanted: CatalogFilterInput["availability"],
  actual: AvailabilityState,
) =>
  !wanted ||
  (wanted === "available" ? actual !== "out_of_stock" : actual === wanted)

const increment = <T extends { count: number }>(
  map: Map<string, T>,
  key: string,
  create: () => Omit<T, "count">,
) => {
  const current = map.get(key)
  if (current) current.count += 1
  else map.set(key, { ...create(), count: 1 } as T)
}

const buildFacets = (products: readonly PublicCatalogProjection[]) => {
  const brands = new Map<string, { handle: string; name: string; count: number }>()
  const categories = new Map<
    string,
    { handle: string; name: string; count: number }
  >()
  const concerns = new Map<
    string,
    { handle: string; name: string; count: number }
  >()
  const attributes = new Map<
    string,
    Map<string, { value: string; label: string; count: number }>
  >()

  for (const product of products) {
    const brand = product.filterData.brand
    increment(brands, brand.handle, () => brand)
    for (const category of product.filterData.categories) {
      increment(categories, category.handle, () => category)
    }
    for (const concern of product.filterData.concerns) {
      increment(concerns, concern.handle, () => concern)
    }
    for (const [code, entries] of Object.entries(product.filterData.attributes)) {
      const values = attributes.get(code) ?? new Map()
      for (const entry of entries) {
        increment(values, entry.value, () => entry)
      }
      attributes.set(code, values)
    }
  }

  const byHandle = <T extends { handle: string }>(values: Map<string, T>) =>
    [...values.values()].sort((left, right) =>
      left.handle.localeCompare(right.handle),
    )
  return {
    brands: byHandle(brands),
    categories: byHandle(categories),
    concerns: byHandle(concerns),
    attributes: Object.fromEntries(
      [...attributes.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([code, values]) => [
          code,
          [...values.values()].sort((left, right) =>
            left.value.localeCompare(right.value),
          ),
        ]),
    ),
  }
}

const MAX_SUGGESTIONS_PER_KIND = 8

const buildSuggestions = (
  products: readonly PublicCatalogProjection[],
  query: string | undefined,
) => {
  const normalizedQuery = normalizeSearchText(query ?? "")
  if (!normalizedQuery) {
    return { brands: [], categories: [], concerns: [] }
  }
  const queryTokens = normalizedQuery.split(" ")
  const matches = (handle: string, name: string) => {
    const candidateTokens = new Set(
      normalizeSearchText(`${handle} ${name}`).split(" ").filter(Boolean),
    )
    return queryTokens.every((token) => candidateTokens.has(token))
  }
  const collect = (
    kind: CatalogSuggestionDto["kind"],
    values: readonly Readonly<{ handle: string; name: string }>[],
  ) =>
    [
      ...new Map(
        values
          .filter((value) => matches(value.handle, value.name))
          .map((value) => [value.handle, { kind, ...value }] as const),
      ).values(),
    ]
      .sort((left, right) => left.handle.localeCompare(right.handle, "en"))
      .slice(0, MAX_SUGGESTIONS_PER_KIND)

  return {
    brands: collect(
      "brand",
      products.map((product) => product.filterData.brand),
    ),
    categories: collect(
      "category",
      products.flatMap((product) => product.filterData.categories),
    ),
    concerns: collect(
      "concern",
      products.flatMap((product) => product.filterData.concerns),
    ),
  }
}

export const buildCatalogDiscoveryPage = (input: {
  products: readonly PublicCatalogProjection[]
  filters: CatalogFilterInput
  relevanceByProductId?: ReadonlyMap<string, number>
}): CatalogDiscoveryPageDto => {
  const relevance = input.relevanceByProductId
  const filtered = input.products.filter((product) => {
    const variant = product.card.selectedVariant
    return (
      (!input.filters.query || relevance?.has(product.card.id)) &&
      intersects(input.filters.brand, [product.filterData.brand.handle]) &&
      intersects(
        input.filters.category,
        product.filterData.categories.map((value) => value.handle),
      ) &&
      intersects(
        input.filters.concern,
        product.filterData.concerns.map((value) => value.handle),
      ) &&
      matchesAttributes(input.filters.attributes, product.filterData.attributes) &&
      (input.filters.minimumPriceToman === undefined ||
        variant.price.sellingPriceToman >= input.filters.minimumPriceToman) &&
      (input.filters.maximumPriceToman === undefined ||
        variant.price.sellingPriceToman <= input.filters.maximumPriceToman) &&
      matchesAvailability(input.filters.availability, variant.availability)
    )
  })

  const sorted = [...filtered].sort((left, right) => {
    const byId = left.card.id.localeCompare(right.card.id)
    switch (input.filters.sort) {
      case "relevance":
        return (
          (relevance?.get(right.card.id) ?? -1) -
            (relevance?.get(left.card.id) ?? -1) || byId
        )
      case "price_asc":
        return (
          left.card.selectedVariant.price.sellingPriceToman -
            right.card.selectedVariant.price.sellingPriceToman || byId
        )
      case "price_desc":
        return (
          right.card.selectedVariant.price.sellingPriceToman -
            left.card.selectedVariant.price.sellingPriceToman || byId
        )
      case "newest":
      default:
        return (
          Date.parse(right.filterData.createdAt) -
            Date.parse(left.filterData.createdAt) || byId
        )
    }
  })
  const total = sorted.length
  const page = input.filters.page ?? 1
  const pageSize = input.filters.pageSize ?? 24
  const offset = (page - 1) * pageSize

  return {
    products: sorted.slice(offset, offset + pageSize).map((item) => item.card),
    total,
    page,
    pageSize,
    pageCount: total === 0 ? 0 : Math.ceil(total / pageSize),
    facets: buildFacets(filtered),
    suggestions: buildSuggestions(input.products, input.filters.query),
  }
}

// Related slots take available products only (spec: an unavailable slot is
// hidden), even though sold-out products are listed elsewhere.
export const selectPublicRelatedCards = (
  current: PublicCatalogProjection,
  products: readonly PublicCatalogProjection[],
) => {
  const selection = selectRelatedProducts({
    currentProductId: current.card.id,
    currentBrandId: current.filterData.brandId,
    currentPurposeIds: current.filterData.purposeIds,
    candidates: products.map((product) => ({
      id: product.card.id,
      brandId: product.filterData.brandId,
      purposeIds: product.filterData.purposeIds,
      isPublished: true,
      isAvailable: product.card.selectedVariant.availability !== "out_of_stock",
      rank: product.filterData.isFeatured ? 0 : 1,
      card: product.card,
    })),
  })
  return {
    samePurpose: selection.samePurpose.map((candidate) => candidate.card),
    sameBrand: selection.sameBrand?.card ?? null,
  }
}
