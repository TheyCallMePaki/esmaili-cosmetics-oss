import type { CatalogDiscoveryPageDto, CatalogFacetValueDto, CatalogProductDto } from "@esmaili/catalog-domain"
import { parseDiscoveryPage, parseFacetValues, parseProductDetail } from "./dto"

export type CatalogListingEndpoint = "products" | "search" | "new-arrivals" | "sale" | "best-sellers"
export type CatalogTaxonomyKind = "brands" | "categories" | "concerns"

export type CatalogClient = Readonly<{
  listing(endpoint: CatalogListingEndpoint, params: URLSearchParams): Promise<CatalogDiscoveryPageDto>
  taxonomy(kind: CatalogTaxonomyKind): Promise<CatalogFacetValueDto[]>
  product(handle: string): Promise<CatalogProductDto>
}>

type CatalogClientOptions = Readonly<{
  baseUrl: string
  publishableKey: string
  fetch?: typeof fetch
  timeoutMs?: number
}>

// The only error a page ever sees. Its message is fixed so no backend detail,
// status body, or validation path can reach the rendered HTML.
export class CatalogUnavailableError extends Error {
  constructor() {
    super("catalog_unavailable")
    this.name = "CatalogUnavailableError"
  }
}

// A product that is not (or no longer) public. Pages turn it into the S16 404.
export class CatalogNotFoundError extends Error {
  constructor() {
    super("catalog_not_found")
    this.name = "CatalogNotFoundError"
  }
}

const DEFAULT_TIMEOUT_MS = 5_000
const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

export const createCatalogClient = ({
  baseUrl,
  publishableKey,
  fetch: fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: CatalogClientOptions): CatalogClient => {
  const backend = new URL(baseUrl)

  const request = async <T>(
    path: string,
    params: URLSearchParams | null,
    parse: (body: unknown) => T,
    { notFoundIsMissing = false } = {},
  ): Promise<T> => {
    if (!publishableKey) {
      console.error("[catalog] MEDUSA_PUBLISHABLE_KEY is not configured")
      throw new CatalogUnavailableError()
    }
    const url = new URL(path, backend)
    if (params) url.search = params.toString()
    try {
      const response = await fetchImpl(url.toString(), {
        headers: { accept: "application/json", "x-publishable-api-key": publishableKey },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (notFoundIsMissing && response.status === 404) throw new CatalogNotFoundError()
      if (!response.ok) {
        console.error(`[catalog] ${path} responded ${response.status}`)
        throw new CatalogUnavailableError()
      }
      return parse(await response.json())
    } catch (error) {
      if (error instanceof CatalogUnavailableError || error instanceof CatalogNotFoundError) throw error
      console.error(`[catalog] ${path} failed: ${error instanceof Error ? error.name : "unknown"}`)
      throw new CatalogUnavailableError()
    }
  }

  return {
    listing: (endpoint, params) =>
      request(`/store/catalog/${endpoint}`, params, (body) => parseDiscoveryPage(body, backend.origin)),
    taxonomy: (kind) =>
      request(`/store/catalog/${kind}`, null, (body) => {
        if (body === null || typeof body !== "object") return parseFacetValues(null, kind)
        return parseFacetValues((body as Record<string, unknown>)[kind], kind)
      }),
    product: async (handle) => {
      if (handle.length > 128 || !HANDLE_PATTERN.test(handle)) throw new CatalogNotFoundError()
      return request(
        `/store/catalog/products/${handle}`,
        null,
        (body) => parseProductDetail(body !== null && typeof body === "object" ? (body as Record<string, unknown>).product : null, backend.origin),
        { notFoundIsMissing: true },
      )
    },
  }
}
