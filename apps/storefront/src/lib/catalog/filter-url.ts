export type CatalogSort = "relevance" | "newest" | "price_asc" | "price_desc"
export type CatalogView = "list" | "grid"
export type CatalogUrlMode = "listing" | "search"
export type CatalogFacetKey = "category" | "brand" | "concern"
export type RawSearchParams = Readonly<Record<string, string | readonly string[] | undefined>>

export type CatalogUrlState = Readonly<{
  q: string | null
  category: readonly string[]
  brand: readonly string[]
  concern: readonly string[]
  minPrice: number | null
  maxPrice: number | null
  available: boolean
  sort: CatalogSort
  view: CatalogView
  page: number
}>

// These bounds mirror the backend's public filter validator, so a canonical
// storefront URL can never produce a backend validation error.
const MAX_QUERY_CODE_POINTS = 120
const MAX_FACETS_PER_FILTER = 20
const MAX_PAGE = 10_000
const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u
const SEARCHABLE_PATTERN = /[\p{L}\p{N}]/u
const PRICE_SEPARATOR_PATTERN = /[,،٫٬\s]/gu
const FACET_KEYS: readonly CatalogFacetKey[] = ["category", "brand", "concern"]
const LISTING_SORTS: readonly CatalogSort[] = ["newest", "price_asc", "price_desc"]
const SEARCH_SORTS: readonly CatalogSort[] = ["relevance", ...LISTING_SORTS]

const all = (raw: RawSearchParams, key: string): readonly string[] => {
  const value = raw[key]
  if (value === undefined) return []
  return typeof value === "string" ? [value] : value
}

const single = (raw: RawSearchParams, key: string): string | undefined => {
  const values = all(raw, key)
  return values.length === 1 ? values[0] : undefined
}

const handles = (raw: RawSearchParams, key: string): readonly string[] => {
  const unique = [...new Set(all(raw, key).map((value) => value.trim()))].filter((value) =>
    HANDLE_PATTERN.test(value),
  )
  return unique.length > MAX_FACETS_PER_FILTER ? [] : unique.sort()
}

const toLatinDigits = (value: string) =>
  value
    .replace(/[۰-۹]/gu, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/gu, (digit) => String(digit.charCodeAt(0) - 0x0660))

const price = (raw: RawSearchParams, key: string): number | null => {
  const value = single(raw, key)
  if (value === undefined) return null
  const digits = toLatinDigits(value).replace(PRICE_SEPARATOR_PATTERN, "")
  if (!/^\d+$/u.test(digits)) return null
  const parsed = Number(digits)
  return Number.isSafeInteger(parsed) ? parsed : null
}

// Shared by the search page, the suggestion route, and the header combobox, so
// all three accept exactly the same text.
export const normalizeSearchQuery = (value: string): string | null => {
  if (CONTROL_CHARACTER_PATTERN.test(value)) return null
  const normalized = value.normalize("NFKC").trim().replace(/\s+/gu, " ")
  if (!normalized || [...normalized].length > MAX_QUERY_CODE_POINTS) return null
  return SEARCHABLE_PATTERN.test(normalized) ? normalized : null
}

const query = (raw: RawSearchParams): string | null => {
  const value = single(raw, "q")
  return value === undefined ? null : normalizeSearchQuery(value)
}

const page = (raw: RawSearchParams): number => {
  const value = single(raw, "page")
  if (value === undefined || !/^[1-9]\d*$/u.test(value)) return 1
  const parsed = Number(value)
  return parsed <= MAX_PAGE ? parsed : 1
}

export const isCatalogHandle = (value: string) => HANDLE_PATTERN.test(value)

export const defaultSort = (mode: CatalogUrlMode): CatalogSort =>
  mode === "search" ? "relevance" : "newest"

export const sortsFor = (mode: CatalogUrlMode): readonly CatalogSort[] =>
  mode === "search" ? SEARCH_SORTS : LISTING_SORTS

export const parseCatalogUrl = (
  raw: RawSearchParams,
  mode: CatalogUrlMode,
  locked?: CatalogFacetKey,
): CatalogUrlState => {
  let minPrice = price(raw, "min_price")
  let maxPrice = price(raw, "max_price")
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    minPrice = null
    maxPrice = null
  }
  const sort = single(raw, "sort") as CatalogSort | undefined
  const facet = (key: CatalogFacetKey) => (key === locked ? [] : handles(raw, key))

  return {
    q: mode === "search" ? query(raw) : null,
    category: facet("category"),
    brand: facet("brand"),
    concern: facet("concern"),
    minPrice,
    maxPrice,
    available: single(raw, "availability") === "available",
    sort: sort && sortsFor(mode).includes(sort) ? sort : defaultSort(mode),
    view: single(raw, "view") === "grid" ? "grid" : "list",
    page: page(raw),
  }
}

export const withCatalogChanges = (
  state: CatalogUrlState,
  changes: Partial<CatalogUrlState>,
): CatalogUrlState => ({ ...state, page: 1, ...changes })

export const serializeCatalogUrl = (state: CatalogUrlState, mode: CatalogUrlMode): string => {
  const params = new URLSearchParams()
  if (mode === "search" && state.q) params.append("q", state.q)
  for (const key of FACET_KEYS) {
    for (const value of state[key]) params.append(key, value)
  }
  if (state.minPrice !== null) params.append("min_price", String(state.minPrice))
  if (state.maxPrice !== null) params.append("max_price", String(state.maxPrice))
  if (state.available) params.append("availability", "available")
  if (state.sort !== defaultSort(mode)) params.append("sort", state.sort)
  if (state.view === "grid") params.append("view", "grid")
  if (state.page > 1) params.append("page", String(state.page))
  return params.toString()
}

export const catalogHref = (basePath: string, state: CatalogUrlState, mode: CatalogUrlMode) => {
  const search = serializeCatalogUrl(state, mode)
  return search ? `${basePath}?${search}` : basePath
}

export const activeFilterCount = (state: CatalogUrlState) =>
  state.category.length +
  state.brand.length +
  state.concern.length +
  (state.minPrice === null ? 0 : 1) +
  (state.maxPrice === null ? 0 : 1) +
  (state.available ? 1 : 0)

export const toBackendParams = (
  state: CatalogUrlState,
  fixed: Partial<Record<CatalogFacetKey, string>>,
): URLSearchParams => {
  const params = new URLSearchParams()
  if (state.q) params.append("q", state.q)
  for (const key of FACET_KEYS) {
    const locked = fixed[key]
    for (const value of locked ? [locked] : state[key]) params.append(key, value)
  }
  if (state.minPrice !== null) params.append("min_price", String(state.minPrice))
  if (state.maxPrice !== null) params.append("max_price", String(state.maxPrice))
  if (state.available) params.append("availability", "available")
  params.append("sort", state.sort)
  params.append("page", String(state.page))
  return params
}
