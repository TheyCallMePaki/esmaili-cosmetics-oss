export const IMPORT_PREVIEW_STATES = ["new", "changed", "unchanged", "warning", "rejected"] as const
export type ImportPreviewState = (typeof IMPORT_PREVIEW_STATES)[number]

export const MEDIA_STATES = ["missing", "source_recorded", "editing", "review", "approved"] as const
export type MediaState = (typeof MEDIA_STATES)[number]

export const AVAILABILITY_STATES = ["in_stock", "low_stock", "out_of_stock"] as const
export type AvailabilityState = (typeof AVAILABILITY_STATES)[number]

export const REVIEW_STATES = ["pending", "approved", "rejected"] as const
export type ReviewState = (typeof REVIEW_STATES)[number]

export const REVIEW_VERIFICATION_STATES = ["unverified", "verified_purchase"] as const
export type ReviewVerificationState = (typeof REVIEW_VERIFICATION_STATES)[number]

export type CatalogImageDto = Readonly<{
  alt: string
  width: number
  height: number
  sources: readonly Readonly<{
    src: string
    type: "image/avif" | "image/webp"
    width: number
  }>[]
}>

export type CatalogPriceDto = Readonly<{
  currency: "TOMAN"
  sellingPriceToman: number
  compareAtPriceToman: number | null
}>

export type CatalogVariantDto = Readonly<{
  id: string
  sku: string
  title: string
  options: Readonly<Record<string, string>>
  price: CatalogPriceDto
  availability: AvailabilityState
}>

export type CatalogCardDto = Readonly<{
  id: string
  handle: string
  title: string
  brand: Readonly<{ handle: string; name: string }>
  concerns: readonly Readonly<{ handle: string; name: string }>[]
  primaryImage: CatalogImageDto
  selectedVariant: CatalogVariantDto
}>

export type CatalogReviewDto = Readonly<{
  id: string
  displayName: string
  text: string
  createdAt: string
  verification: ReviewVerificationState
  officialReply: Readonly<{ text: string; createdAt: string }> | null
}>

export type CatalogTextureScaleDto = Readonly<{
  kind: "texture" | "scale"
  image: CatalogImageDto
}>

export type CatalogProductDto = CatalogCardDto & Readonly<{
  // Primary first, then gallery shots; texture and scale images are separate (M15).
  gallery: readonly CatalogImageDto[]
  textureScale: readonly CatalogTextureScaleDto[]
  variants: readonly CatalogVariantDto[]
  facts: readonly Readonly<{
    label: string
    value: string
    reviewState: "reviewed" | "source_recorded"
  }>[]
  reviews: readonly CatalogReviewDto[]
  related: Readonly<{
    samePurpose: readonly CatalogCardDto[]
    sameBrand: CatalogCardDto | null
  }>
}>

export type CatalogFacetValueDto = Readonly<{
  handle: string
  name: string
  count: number
}>

export type CatalogAttributeFacetValueDto = Readonly<{
  value: string
  label: string
  count: number
}>

export type CatalogFacetsDto = Readonly<{
  brands: readonly CatalogFacetValueDto[]
  categories: readonly CatalogFacetValueDto[]
  concerns: readonly CatalogFacetValueDto[]
  attributes: Readonly<
    Record<string, readonly CatalogAttributeFacetValueDto[]>
  >
}>

export type CatalogDiscoveryPageDto = Readonly<{
  products: readonly CatalogCardDto[]
  total: number
  page: number
  pageSize: number
  pageCount: number
  facets: CatalogFacetsDto
  suggestions: CatalogSuggestionsDto
}>

export type CatalogSuggestionDto = Readonly<{
  kind: "brand" | "category" | "concern"
  handle: string
  name: string
}>

export type CatalogSuggestionsDto = Readonly<{
  brands: readonly CatalogSuggestionDto[]
  categories: readonly CatalogSuggestionDto[]
  concerns: readonly CatalogSuggestionDto[]
}>

export type CatalogFilterInput = Readonly<{
  query?: string
  category?: readonly string[]
  brand?: readonly string[]
  concern?: readonly string[]
  attributes?: Readonly<Record<string, readonly string[]>>
  minimumPriceToman?: number
  maximumPriceToman?: number
  // "available" means in stock or low stock; sold-out products are listed otherwise.
  availability?: AvailabilityState | "available"
  sort?: "relevance" | "newest" | "price_asc" | "price_desc"
  page?: number
  pageSize?: number
}>

export type CatalogImportDifference = Readonly<{
  field: "title" | "imported_value_toman" | "stock"
  before: string | number | null
  after: string | number
}>

export type CatalogImportPreviewRow = Readonly<{
  rowNumber: number
  sku: string | null
  state: ImportPreviewState
  differences: readonly CatalogImportDifference[]
  rejectionCodes: readonly string[]
}>
