import { describe, expect, it } from "vitest"
import {
  activeFilterCount,
  catalogHref,
  parseCatalogUrl,
  serializeCatalogUrl,
  toBackendParams,
  withCatalogChanges,
} from "./filter-url"

describe("catalog URL codec", () => {
  it("parses a complete listing URL into typed state", () => {
    expect(
      parseCatalogUrl(
        {
          category: ["skin-care", "cleansers"],
          brand: "cinere",
          concern: "dryness",
          min_price: "100000",
          max_price: "900000",
          sort: "price_asc",
          view: "grid",
          page: "3",
        },
        "listing",
      ),
    ).toEqual({
      q: null,
      category: ["cleansers", "skin-care"],
      brand: ["cinere"],
      concern: ["dryness"],
      minPrice: 100000,
      maxPrice: 900000,
      available: false,
      sort: "price_asc",
      view: "grid",
      page: 3,
    })
  })

  it("falls back to defaults for unknown keys, bad values, and repeated scalars", () => {
    expect(
      parseCatalogUrl(
        {
          utm_source: "x",
          brand: ["cinere", "Bad Handle!", "cinere"],
          min_price: "1.5",
          sort: ["newest", "price_desc"],
          view: "tiles",
          page: "0",
        },
        "listing",
      ),
    ).toEqual({
      q: null,
      category: [],
      brand: ["cinere"],
      concern: [],
      minPrice: null,
      maxPrice: null,
      available: false,
      sort: "newest",
      view: "list",
      page: 1,
    })
  })

  it("drops a whole facet list beyond the backend cap", () => {
    const brand = Array.from({ length: 21 }, (_, index) => `brand-${index}`)
    expect(parseCatalogUrl({ brand }, "listing").brand).toEqual([])
  })

  it("reads Persian and Arabic digits and separators in price bounds", () => {
    const state = parseCatalogUrl({ min_price: "۱۰۰٬۰۰۰", max_price: "٥٠٠,٠٠٠" }, "listing")
    expect([state.minPrice, state.maxPrice]).toEqual([100000, 500000])
  })

  it("drops an inverted price range instead of sending it to the backend", () => {
    const state = parseCatalogUrl({ min_price: "900", max_price: "100" }, "listing")
    expect([state.minPrice, state.maxPrice]).toEqual([null, null])
  })

  it("keeps relevance sort for search only", () => {
    expect(parseCatalogUrl({ sort: "relevance" }, "listing").sort).toBe("newest")
    expect(parseCatalogUrl({ q: "کرم" }, "search").sort).toBe("relevance")
    expect(parseCatalogUrl({ q: "کرم", sort: "price_desc" }, "search").sort).toBe("price_desc")
  })

  it("normalizes the query and rejects empty, control, or overlong text", () => {
    expect(parseCatalogUrl({ q: "  کرم   آبرسان " }, "search").q).toBe("کرم آبرسان")
    expect(parseCatalogUrl({ q: "   " }, "search").q).toBeNull()
    expect(parseCatalogUrl({ q: "a\u0000b" }, "search").q).toBeNull()
    expect(parseCatalogUrl({ q: "ک".repeat(121) }, "search").q).toBeNull()
    expect(parseCatalogUrl({ q: "!!!" }, "search").q).toBeNull()
    expect(parseCatalogUrl({ q: "کرم" }, "listing").q).toBeNull()
  })

  it("serializes in a fixed key order and omits defaults", () => {
    const state = parseCatalogUrl(
      {
        page: "2",
        view: "grid",
        sort: "price_desc",
        concern: "acne",
        brand: ["b-two", "a-one"],
        max_price: "5000",
      },
      "listing",
    )
    expect(serializeCatalogUrl(state, "listing")).toBe(
      "brand=a-one&brand=b-two&concern=acne&max_price=5000&sort=price_desc&view=grid&page=2",
    )
    expect(serializeCatalogUrl(parseCatalogUrl({}, "listing"), "listing")).toBe("")
    expect(serializeCatalogUrl(parseCatalogUrl({ q: "کرم" }, "search"), "search")).toBe(
      "q=%DA%A9%D8%B1%D9%85",
    )
  })

  it("is idempotent, so a canonical redirect can never loop", () => {
    const inputs = [
      { brand: ["x", "x", "y"], min_price: "۱۲", sort: ["a", "b"], page: "02" },
      { q: "  سرم  ویتامین ", sort: "relevance", view: "grid" },
      { category: "a-b", max_price: "", min_price: "" },
    ]
    for (const input of inputs) {
      for (const mode of ["listing", "search"] as const) {
        const once = serializeCatalogUrl(parseCatalogUrl(input, mode), mode)
        const reparsed = Object.fromEntries(
          [...new URLSearchParams(once).keys()].map((key) => [
            key,
            new URLSearchParams(once).getAll(key),
          ]),
        )
        expect(serializeCatalogUrl(parseCatalogUrl(reparsed, mode), mode)).toBe(once)
      }
    }
  })

  it("resets the page whenever filters change", () => {
    const state = parseCatalogUrl({ brand: "cinere", page: "4" }, "listing")
    expect(withCatalogChanges(state, { brand: [] }).page).toBe(1)
    expect(withCatalogChanges(state, { page: 2 }).page).toBe(2)
  })

  it("builds hrefs on a base path", () => {
    const state = parseCatalogUrl({ sort: "price_asc" }, "listing")
    expect(catalogHref("/shop", state, "listing")).toBe("/shop?sort=price_asc")
    expect(catalogHref("/shop", withCatalogChanges(state, { sort: "newest" }), "listing")).toBe(
      "/shop",
    )
  })

  it("counts active filters but not sort, view, or page", () => {
    const state = parseCatalogUrl(
      { brand: ["a", "b"], concern: "c", min_price: "1", max_price: "9", sort: "price_asc", view: "grid" },
      "listing",
    )
    expect(activeFilterCount(state)).toBe(5)
  })

  it("projects only allowlisted backend parameters and merges the page's fixed facet", () => {
    const state = parseCatalogUrl(
      { brand: "cinere", view: "grid", page: "2", min_price: "10" },
      "listing",
    )
    expect(toBackendParams(state, { category: "skin-care" }).toString()).toBe(
      "category=skin-care&brand=cinere&min_price=10&sort=newest&page=2",
    )
    expect(
      toBackendParams(parseCatalogUrl({ q: "کرم" }, "search"), {}).toString(),
    ).toBe("q=%DA%A9%D8%B1%D9%85&sort=relevance&page=1")
  })

  it("reads the only-available switch and places it after price in every URL", () => {
    expect(parseCatalogUrl({ availability: "available" }, "listing").available).toBe(true)
    for (const value of ["in_stock", "out_of_stock", "yes", ""]) {
      expect(parseCatalogUrl({ availability: value }, "listing").available).toBe(false)
    }
    expect(parseCatalogUrl({ availability: ["available", "available"] }, "listing").available).toBe(false)

    const state = parseCatalogUrl({ availability: "available", max_price: "9", sort: "price_asc" }, "listing")
    expect(serializeCatalogUrl(state, "listing")).toBe("max_price=9&availability=available&sort=price_asc")
    expect(toBackendParams(state, {}).toString()).toBe("max_price=9&availability=available&sort=price_asc&page=1")
    expect(activeFilterCount(state)).toBe(2)
  })

  it("ignores shopper values for the facet a taxonomy page locks", () => {
    const state = parseCatalogUrl({ brand: ["lafarrerr"], concern: "acne" }, "listing", "brand")
    expect(state.brand).toEqual([])
    expect(state.concern).toEqual(["acne"])
    expect(toBackendParams(state, { brand: "cinere" }).getAll("brand")).toEqual(["cinere"])
  })
})
