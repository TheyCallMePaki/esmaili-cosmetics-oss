import { CatalogUnavailableError } from "@/lib/catalog/client"
import { normalizeSearchQuery } from "@/lib/catalog/filter-url"
import { loadSuggestions } from "@/lib/catalog/queries"
import { EMPTY_SUGGESTIONS, suggestionQuery } from "@/lib/catalog/suggestions"

const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } })

// Design map S4: the combobox's only data source. The browser never calls the
// catalog API; this route validates `q` with the search page's own rules.
export async function GET(request: Request) {
  const values = new URL(request.url).searchParams.getAll("q")
  const normalized = values.length === 1 ? normalizeSearchQuery(values[0] ?? "") : null
  if (normalized === null) return json({ error: "invalid_query" }, 400)
  const query = suggestionQuery(normalized)
  if (query === null) return json(EMPTY_SUGGESTIONS, 200)
  try {
    return json(await loadSuggestions(query), 200)
  } catch (error) {
    if (error instanceof CatalogUnavailableError) return json({ error: "catalog_unavailable" }, 503)
    throw error
  }
}
