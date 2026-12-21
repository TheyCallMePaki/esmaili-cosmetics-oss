import { describe, expect, it } from "vitest"
import { normalizeSku } from "./sku"

describe("stable SKU normalization", () => {
  it("normalizes width, trims edges, and uppercases Latin", () => {
    expect(normalizeSku("  ａｂ-１２۳  ")).toBe("AB-12۳")
    expect(normalizeSku("sku_کرم.01")).toBe("SKU_کرم.01")
  })

  it("does not silently collapse or invent identifiers", () => {
    expect(() => normalizeSku("AB 123")).toThrow(/whitespace/i)
    expect(() => normalizeSku("AB/123")).toThrow(/character/i)
    expect(() => normalizeSku("AB\\123")).toThrow(/character/i)
  })

  it("rejects empty, control, and unsupported values", () => {
    expect(() => normalizeSku("   ")).toThrow(/empty/i)
    expect(() => normalizeSku("AB\u0000123")).toThrow(/character/i)
    expect(() => normalizeSku("AB🙂123")).toThrow(/character/i)
  })

  it("caps identifiers by Unicode code point rather than UTF-16 width", () => {
    expect(normalizeSku("ک".repeat(80))).toBe("ک".repeat(80))
    expect(() => normalizeSku("ک".repeat(81))).toThrow(/80/i)
  })
})
