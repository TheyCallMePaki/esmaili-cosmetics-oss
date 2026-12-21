import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { discoveryPage, productDetail } from "@/test/catalog-fixtures"
import { CatalogUnavailableError } from "./client"
import { loadListing, loadProduct, loadTaxonomyEntry } from "./queries"

class RedirectSignal extends Error {
  constructor(readonly location: string) {
    super(`redirect:${location}`)
  }
}

class NotFoundSignal extends Error {}

vi.mock("next/navigation", () => ({
  redirect: (location: string) => {
    throw new RedirectSignal(location)
  },
  notFound: () => {
    throw new NotFoundSignal("not found")
  },
}))

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "http://backend.test:9000")
  vi.stubEnv("MEDUSA_PUBLISHABLE_KEY", "pk_test_public")
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("loadListing", () => {
  it("redirects a non-canonical URL before contacting the backend", async () => {
    await expect(
      loadListing({ raw: { page: "1", brand: ["b", "a"], utm: "x" }, mode: "listing", basePath: "/shop", endpoint: "products" }),
    ).rejects.toMatchObject({ location: "/shop?brand=a&brand=b" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("loads a canonical URL with the page's fixed facet", async () => {
    fetchMock.mockResolvedValue(jsonResponse(discoveryPage()))
    const result = await loadListing({
      raw: { concern: "dryness" },
      mode: "listing",
      basePath: "/brands/cinere",
      endpoint: "products",
      locked: "brand",
      fixed: { brand: "cinere" },
    })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://backend.test:9000/store/catalog/products?brand=cinere&concern=dryness&sort=newest&page=1",
    )
    expect(result.state.concern).toEqual(["dryness"])
    expect(result.page.total).toBe(1)
  })

  it("sends a past-the-end page to the last real page", async () => {
    fetchMock.mockResolvedValue(jsonResponse(discoveryPage({ page: 9, pageCount: 3, total: 60 })))
    await expect(
      loadListing({ raw: { page: "9" }, mode: "listing", basePath: "/shop", endpoint: "products" }),
    ).rejects.toMatchObject({ location: "/shop?page=3" })
  })

  it("fails closed without backend configuration", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "")
    await expect(loadListing({ raw: {}, mode: "listing", basePath: "/shop", endpoint: "products" })).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    )
  })
})

describe("loadTaxonomyEntry", () => {
  it("finds a public taxonomy entry by handle and returns null for an unknown one", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ brands: [{ handle: "cinere", name: "Cinere", count: 3 }] }))
    await expect(loadTaxonomyEntry("brands", "cinere")).resolves.toEqual({ handle: "cinere", name: "Cinere", count: 3 })
    await expect(loadTaxonomyEntry("brands", "missing")).resolves.toBeNull()
  })
})

describe("loadProduct", () => {
  it("returns the product with the variant its canonical URL selects", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ product: productDetail() }))
    const { product, selected } = await loadProduct("cinere-hydrating-cream", { variant: "variant_b" })
    expect(product.handle).toBe("cinere-hydrating-cream")
    expect(selected.id).toBe("variant_b")
  })

  it("redirects a stale or invented variant to the canonical product URL", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ product: productDetail() }))
    await expect(loadProduct("cinere-hydrating-cream", { variant: "variant_zz" })).rejects.toThrow(
      "redirect:/products/cinere-hydrating-cream",
    )
  })

  it("turns a removed product into the 404 page and an outage into the error page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    fetchMock.mockResolvedValue(jsonResponse({ message: "Product not found" }, 404))
    await expect(loadProduct("gone-product", {})).rejects.toBeInstanceOf(NotFoundSignal)

    fetchMock.mockResolvedValue(jsonResponse({ message: "boom" }, 500))
    await expect(loadProduct("broken-product", {})).rejects.toBeInstanceOf(CatalogUnavailableError)
  })
})
