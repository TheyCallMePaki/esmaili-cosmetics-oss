import { afterEach, describe, expect, it, vi } from "vitest"
import { CatalogNotFoundError, CatalogUnavailableError, createCatalogClient } from "./client"
import { discoveryPage, productCard, productDetail } from "@/test/catalog-fixtures"

const BASE_URL = "http://backend.test:9000"

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })

const clientWith = (fetchImpl: typeof fetch, timeoutMs = 50) =>
  createCatalogClient({ baseUrl: BASE_URL, publishableKey: "pk_test_public", fetch: fetchImpl, timeoutMs })

afterEach(() => vi.restoreAllMocks())

describe("catalog client", () => {
  it("sends only the publishable key and the given parameters to the listing endpoint", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(discoveryPage()))
    await clientWith(fetchImpl).listing("products", new URLSearchParams("brand=cinere&page=1"))

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${BASE_URL}/store/catalog/products?brand=cinere&page=1`)
    expect(init.headers).toEqual({
      accept: "application/json",
      "x-publishable-api-key": "pk_test_public",
    })
    expect(init.cache).toBe("no-store")
    expect(init.redirect).toBe("error")
  })

  it("returns a validated copy without unknown fields", async () => {
    const card = { ...productCard(), importedValueToman: 1, internal: "x" }
    const fetchImpl = vi.fn(async () => jsonResponse(discoveryPage({ products: [card] })))
    const page = await clientWith(fetchImpl).listing("search", new URLSearchParams("q=x"))

    expect(page.products[0]).toEqual(productCard())
    expect(JSON.stringify(page)).not.toMatch(/importedValueToman|internal/u)
  })

  it("maps a backend error status to a generic unavailable error without internals", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImpl = vi.fn(async () => jsonResponse({ message: "relation catalog_x does not exist" }, 500))
    const failure = clientWith(fetchImpl).listing("products", new URLSearchParams())

    await expect(failure).rejects.toBeInstanceOf(CatalogUnavailableError)
    await expect(failure).rejects.not.toThrow(/relation|catalog_x/u)
  })

  it("times out a slow backend", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))
        }),
    )
    await expect(clientWith(fetchImpl, 10).listing("products", new URLSearchParams())).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    )
  })

  it.each([
    ["a negative price", { selectedVariant: { ...productCard().selectedVariant, price: { currency: "TOMAN", sellingPriceToman: -1, compareAtPriceToman: null } } }],
    ["a fractional price", { selectedVariant: { ...productCard().selectedVariant, price: { currency: "TOMAN", sellingPriceToman: 10.5, compareAtPriceToman: null } } }],
    ["an unknown availability", { selectedVariant: { ...productCard().selectedVariant, availability: "maybe" } }],
    ["an image on another origin", { primaryImage: { ...productCard().primaryImage, sources: [{ src: "https://evil.test/a.webp", type: "image/webp", width: 320 }] } }],
    ["a script image URL", { primaryImage: { ...productCard().primaryImage, sources: [{ src: "javascript:alert(1)", type: "image/webp", width: 320 }] } }],
    ["an unsafe handle", { handle: "../admin" }],
  ])("rejects a response with %s", async (_label, override) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImpl = vi.fn(async () => jsonResponse(discoveryPage({ products: [{ ...productCard(), ...override }] })))
    await expect(clientWith(fetchImpl).listing("products", new URLSearchParams())).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    )
  })

  it("fails closed when the publishable key is not configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImpl = vi.fn(async () => jsonResponse(discoveryPage()))
    const client = createCatalogClient({ baseUrl: BASE_URL, publishableKey: "", fetch: fetchImpl })

    await expect(client.listing("products", new URLSearchParams())).rejects.toBeInstanceOf(CatalogUnavailableError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("reads a taxonomy list", async () => {
    const brands = [{ handle: "cinere", name: "Cinere", count: 3 }]
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({ brands }))
    await expect(clientWith(fetchImpl).taxonomy("brands")).resolves.toEqual(brands)
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(`${BASE_URL}/store/catalog/brands`)
  })

  it("reads one product by handle and rebuilds every nested field", async () => {
    const detail = productDetail()
    const noisy = {
      ...detail,
      importedValueToman: 1,
      reviews: detail.reviews.map((review) => ({ ...review, moderatorId: "user_1", rejectionReason: null })),
      facts: detail.facts.map((fact) => ({ ...fact, sourceUrl: "https://x.test" })),
    }
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({ product: noisy }))
    const product = await clientWith(fetchImpl).product("cinere-hydrating-cream")

    expect(fetchImpl.mock.calls[0]?.[0]).toBe(`${BASE_URL}/store/catalog/products/cinere-hydrating-cream`)
    expect(product).toEqual(detail)
    expect(JSON.stringify(product)).not.toMatch(/importedValueToman|moderatorId|rejectionReason|sourceUrl/u)
  })

  it("maps a missing product to a not-found error, distinct from an outage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const missing = vi.fn(async () => jsonResponse({ message: "Product not found" }, 404))
    await expect(clientWith(missing).product("gone")).rejects.toBeInstanceOf(CatalogNotFoundError)

    const broken = vi.fn(async () => jsonResponse({ message: "boom" }, 500))
    await expect(clientWith(broken).product("gone")).rejects.toBeInstanceOf(CatalogUnavailableError)
  })

  it("refuses an unsafe handle without contacting the backend", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ product: productDetail() }))
    await expect(clientWith(fetchImpl).product("../admin")).rejects.toBeInstanceOf(CatalogNotFoundError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it.each([
    ["an unknown review verification", { reviews: [{ ...productDetail().reviews[0], verification: "trusted" }] }],
    ["a review date that is not a date", { reviews: [{ ...productDetail().reviews[0], createdAt: "yesterday" }] }],
    ["a fact with an unknown review state", { facts: [{ label: "a", value: "b", reviewState: "draft" }] }],
    ["a gallery image on another origin", { gallery: [{ ...productCard().primaryImage, sources: [{ src: "https://evil.test/a.webp", type: "image/webp", width: 320 }] }] }],
    ["an unknown texture kind", { textureScale: [{ kind: "video", image: productCard().primaryImage }] }],
    ["more than two same-purpose slots", { related: { samePurpose: [productCard(), productCard(), productCard()], sameBrand: null } }],
    ["no variants", { variants: [] }],
  ])("rejects a product with %s", async (_label, override) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImpl = vi.fn(async () => jsonResponse({ product: { ...productDetail(), ...override } }))
    await expect(clientWith(fetchImpl).product("cinere-hydrating-cream")).rejects.toBeInstanceOf(CatalogUnavailableError)
  })
})
