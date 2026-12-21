import { normalizeSearchQuery } from "./filter-url"

// Design map S4: what the header combobox receives. Handles and names only, so
// no price, stock, or provenance ever travels through the suggestion route.
export type SuggestionEntry = Readonly<{ handle: string; name: string }>

export type SuggestionKind = "products" | "brands" | "categories" | "concerns"

export type SearchSuggestions = Readonly<Record<SuggestionKind, readonly SuggestionEntry[]>>

export const SUGGESTION_KINDS: readonly SuggestionKind[] = ["products", "brands", "categories", "concerns"]

export const MAX_SUGGESTIONS_PER_KIND = 8

const MIN_SUGGESTION_CODE_POINTS = 2

export const EMPTY_SUGGESTIONS: SearchSuggestions = { products: [], brands: [], categories: [], concerns: [] }

// A query worth suggesting for: valid for the search page and at least two
// characters long. Anything else asks nothing of the server.
export const suggestionQuery = (value: string): string | null => {
  const normalized = normalizeSearchQuery(value)
  return normalized !== null && [...normalized].length >= MIN_SUGGESTION_CODE_POINTS ? normalized : null
}
