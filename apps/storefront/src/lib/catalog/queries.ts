import type { CatalogDiscoveryPageDto, CatalogFacetValueDto, CatalogProductDto, CatalogVariantDto } from "@esmaili/catalog-domain"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"
import {
  type CatalogClient,
  type CatalogListingEndpoint,
  type CatalogTaxonomyKind,
  CatalogNotFoundError,
  CatalogUnavailableError,
  createCatalogClient,
} from "./client"
import {
  type CatalogFacetKey,
  type CatalogUrlMode,
  type CatalogUrlState,
  type RawSearchParams,
  catalogHref,
  parseCatalogUrl,
  toBackendParams,
  withCatalogChanges,
} from "./filter-url"
import { resolveProductUrl } from "./product-url"
import { MAX_SUGGESTIONS_PER_KIND, type SearchSuggestions, type SuggestionEntry } from "./suggestions"

// The publishable key is public by design, but it is read on the server only so
// the browser never talks to the catalog API directly.
const catalogClient = (): CatalogClient => {
  const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
  if (!baseUrl) {
    console.error("[catalog] NEXT_PUBLIC_MEDUSA_BACKEND_URL is not configured")
    throw new CatalogUnavailableError()
  }
  return createCatalogClient({ baseUrl, publishableKey: process.env.MEDUSA_PUBLISHABLE_KEY ?? "" })
}

const requestedSearch = (raw: RawSearchParams) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(raw)) {
    for (const entry of typeof value === "string" ? [value] : (value ?? [])) params.append(key, entry)
  }
  return params.toString()
}

export type ListingRequest = Readonly<{
  raw: RawSearchParams
  mode: CatalogUrlMode
  basePath: string
  endpoint: CatalogListingEndpoint
  locked?: CatalogFacetKey
  fixed?: Partial<Record<CatalogFacetKey, string>>
}>

export type ListingResult = Readonly<{ state: CatalogUrlState; page: CatalogDiscoveryPageDto }>

export const canonicalListingState = ({ raw, mode, basePath, locked }: Pick<ListingRequest, "raw" | "mode" | "basePath" | "locked">) => {
  const state = parseCatalogUrl(raw, mode, locked)
  const canonical = catalogHref(basePath, state, mode)
  const requested = requestedSearch(raw)
  if (canonical !== (requested ? `${basePath}?${requested}` : basePath)) redirect(canonical)
  return state
}

export const loadListing = async (request: ListingRequest): Promise<ListingResult> => {
  const state = canonicalListingState(request)
  const page = await catalogClient().listing(request.endpoint, toBackendParams(state, request.fixed ?? {}))
  if (page.pageCount > 0 && state.page > page.pageCount) {
    redirect(catalogHref(request.basePath, withCatalogChanges(state, { page: page.pageCount }), request.mode))
  }
  return { state, page }
}

export const loadTaxonomy = cache(
  (kind: CatalogTaxonomyKind): Promise<CatalogFacetValueDto[]> => catalogClient().taxonomy(kind),
)

export const loadTaxonomyEntry = async (kind: CatalogTaxonomyKind, handle: string) =>
  (await loadTaxonomy(kind)).find((entry) => entry.handle === handle) ?? null

// Metadata and the page share one request per render.
const fetchProduct = cache((handle: string) => catalogClient().product(handle))

export const loadProductDetail = async (handle: string): Promise<CatalogProductDto> => {
  try {
    return await fetchProduct(handle)
  } catch (error) {
    if (error instanceof CatalogNotFoundError) notFound()
    throw error
  }
}

export type ProductResult = Readonly<{ product: CatalogProductDto; selected: CatalogVariantDto }>

export const loadProduct = async (handle: string, raw: RawSearchParams): Promise<ProductResult> => {
  const product = await loadProductDetail(handle)
  const { selected, canonical } = resolveProductUrl(product, raw)
  if (canonical) redirect(canonical)
  return { product, selected }
}

const suggestionEntries = (entries: readonly SuggestionEntry[]): SuggestionEntry[] =>
  entries.slice(0, MAX_SUGGESTIONS_PER_KIND).map(({ handle, name }) => ({ handle, name }))

// Design map S4. `query` is already normalized by the suggestion route.
export const loadSuggestions = async (query: string): Promise<SearchSuggestions> => {
  const params = new URLSearchParams({
    q: query,
    sort: "relevance",
    page: "1",
    page_size: String(MAX_SUGGESTIONS_PER_KIND),
  })
  const page = await catalogClient().listing("search", params)
  return {
    products: suggestionEntries(page.products.map((product) => ({ handle: product.handle, name: product.title }))),
    brands: suggestionEntries(page.suggestions.brands),
    categories: suggestionEntries(page.suggestions.categories),
    concerns: suggestionEntries(page.suggestions.concerns),
  }
}
