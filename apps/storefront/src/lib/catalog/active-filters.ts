import type { CatalogDiscoveryPageDto } from "@esmaili/catalog-domain"
import { formatToman } from "./format"
import { type CatalogFacetKey, type CatalogUrlState, withCatalogChanges } from "./filter-url"

export type FacetNames = Readonly<Record<CatalogFacetKey, ReadonlyMap<string, string>>>

export type ActiveFilter = Readonly<{
  id: string
  label: string
  without: CatalogUrlState
}>

export const FACET_LABELS: Readonly<Record<CatalogFacetKey, string>> = {
  category: "دسته",
  brand: "برند",
  concern: "کاربرد",
}

export const AVAILABLE_ONLY_LABEL = "فقط کالاهای موجود"

const FACET_ORDER: readonly CatalogFacetKey[] = ["category", "brand", "concern"]

export const emptyFacetNames = (): FacetNames => ({
  category: new Map(),
  brand: new Map(),
  concern: new Map(),
})

// Selected handles are named from the page's own facets and suggestions; a
// handle the backend no longer reports falls back to the handle itself.
export const facetNamesFrom = (page: CatalogDiscoveryPageDto): FacetNames => ({
  category: new Map([...page.suggestions.categories, ...page.facets.categories].map((entry) => [entry.handle, entry.name])),
  brand: new Map([...page.suggestions.brands, ...page.facets.brands].map((entry) => [entry.handle, entry.name])),
  concern: new Map([...page.suggestions.concerns, ...page.facets.concerns].map((entry) => [entry.handle, entry.name])),
})

export const activeFilters = (state: CatalogUrlState, names: FacetNames): ActiveFilter[] => [
  ...FACET_ORDER.flatMap((key) =>
    state[key].map((handle) => ({
      id: `${key}:${handle}`,
      label: `${FACET_LABELS[key]}: ${names[key].get(handle) ?? handle}`,
      without: withCatalogChanges(state, { [key]: state[key].filter((value) => value !== handle) }),
    })),
  ),
  ...(state.minPrice === null
    ? []
    : [{ id: "min_price", label: `حداقل قیمت: ${formatToman(state.minPrice)}`, without: withCatalogChanges(state, { minPrice: null }) }]),
  ...(state.maxPrice === null
    ? []
    : [{ id: "max_price", label: `حداکثر قیمت: ${formatToman(state.maxPrice)}`, without: withCatalogChanges(state, { maxPrice: null }) }]),
  ...(state.available
    ? [{ id: "availability", label: AVAILABLE_ONLY_LABEL, without: withCatalogChanges(state, { available: false }) }]
    : []),
]

export const withoutFilters = (state: CatalogUrlState): CatalogUrlState =>
  withCatalogChanges(state, { category: [], brand: [], concern: [], minPrice: null, maxPrice: null, available: false })
