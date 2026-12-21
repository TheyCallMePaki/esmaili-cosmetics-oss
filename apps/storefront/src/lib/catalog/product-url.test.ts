import { describe, expect, it } from "vitest"
import { productDetail } from "@/test/catalog-fixtures"
import { productPath, resolveProductUrl } from "./product-url"

describe("product URL", () => {
  const product = productDetail()

  it("shows the default variant on the plain path", () => {
    expect(resolveProductUrl(product, {})).toEqual({ selected: product.variants[0], canonical: null })
    expect(productPath(product, product.variants[0])).toBe("/products/cinere-hydrating-cream")
  })

  it("selects a listed variant through the canonical variant parameter", () => {
    expect(resolveProductUrl(product, { variant: "variant_b" })).toEqual({ selected: product.variants[1], canonical: null })
    expect(productPath(product, product.variants[1])).toBe("/products/cinere-hydrating-cream?variant=variant_b")
  })

  it.each([
    ["the default variant spelled out", { variant: "variant_a" }],
    ["an unknown variant", { variant: "variant_zz" }],
    ["a repeated variant", { variant: ["variant_b", "variant_b"] }],
    ["an unknown parameter", { utm_source: "x" }],
  ])("redirects %s to the canonical URL", (_label, raw) => {
    const resolved = resolveProductUrl(product, raw)
    expect(resolved.canonical).not.toBeNull()
    expect(resolved.canonical).toMatch(/^\/products\/cinere-hydrating-cream(\?variant=variant_b)?$/u)
  })

  it("keeps a valid variant while dropping other parameters", () => {
    expect(resolveProductUrl(product, { variant: "variant_b", ref: "x" }).canonical).toBe(
      "/products/cinere-hydrating-cream?variant=variant_b",
    )
  })
})
