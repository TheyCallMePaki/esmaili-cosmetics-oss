import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { discoveryPage, productCard } from "@/test/catalog-fixtures"
import { GET } from "./route"

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const fetchMock = vi.fn()

const suggest = (search: string) => GET(new Request(`http://shop.test/search/suggestions${search}`))

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "http://backend.test:9000")
  vi.stubEnv("MEDUSA_PUBLISHABLE_KEY", "pk_test_public")
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("GET /search/suggestions", () => {
  it("asks the catalog search for one page of eight and returns only handles and names", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        discoveryPage({
          products: [productCard(), productCard({ id: "prod_b", handle: "cinere-cleanser", title: "پاک‌کننده سینره" })],
          suggestions: {
            brands: [{ kind: "brand", handle: "cinere", name: "Cinere" }],
            categories: [{ kind: "category", handle: "cleansers", name: "پاک‌کننده" }],
            concerns: [{ kind: "concern", handle: "dryness", name: "خشکی" }],
          },
        }),
      ),
    )

    const response = await suggest("?q=%20%20Cinere%20%20")

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://backend.test:9000/store/catalog/search?q=Cinere&sort=relevance&page=1&page_size=8",
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({
      products: [
        { handle: "cinere-hydrating-cream", name: "کرم آبرسان سینره" },
        { handle: "cinere-cleanser", name: "پاک‌کننده سینره" },
      ],
      brands: [{ handle: "cinere", name: "Cinere" }],
      categories: [{ handle: "cleansers", name: "پاک‌کننده" }],
      concerns: [{ handle: "dryness", name: "خشکی" }],
    })
  })

  it("never returns more than eight of a kind, whatever the backend sends", async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      productCard({ id: `prod_${index}`, handle: `cream-${index + 1}`, title: `کرم ${index + 1}` }),
    )
    fetchMock.mockResolvedValue(jsonResponse(discoveryPage({ products: many })))

    const body = await (await suggest("?q=cream")).json()

    expect(body.products).toHaveLength(8)
  })

  it("answers a query under two characters with no suggestions and no backend call", async () => {
    const response = await suggest("?q=%20a%20")

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ products: [], brands: [], categories: [], concerns: [] })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ["a missing query", ""],
    ["a repeated query", "?q=cream&q=serum"],
    ["an overlong query", `?q=${"a".repeat(121)}`],
    ["control characters", "?q=cr%0Aeam"],
    ["no letter or digit", "?q=!!"],
  ])("rejects %s before contacting the backend", async (_label, search) => {
    const response = await suggest(search)

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: "invalid_query" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("hides every backend detail when the catalog is unavailable", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "internal table catalog_x missing" }, 500))

    const response = await suggest("?q=cream")

    expect(response.status).toBe(503)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.text()).toBe(JSON.stringify({ error: "catalog_unavailable" }))
  })
})
