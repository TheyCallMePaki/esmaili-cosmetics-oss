import { describe, expect, it } from "vitest"
import { asToman, irrToToman, tomanToIrr } from "./money"

describe("Toman money", () => {
  it("accepts only non-negative safe integers", () => {
    expect(asToman(0)).toBe(0)
    expect(asToman(125_000)).toBe(125_000)

    for (const invalid of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => asToman(invalid)).toThrow()
    }
  })

  it("projects Toman to exact ISO IRR", () => {
    expect(tomanToIrr(asToman(125_000))).toBe(1_250_000)
    expect(irrToToman(1_250_000)).toBe(125_000)
  })

  it("rejects IRR that cannot round-trip to integer Toman", () => {
    expect(() => irrToToman(1_250_001)).toThrow(/divisible by 10/i)
    expect(() => irrToToman(-10)).toThrow()
    expect(() => irrToToman(1.5)).toThrow()
  })

  it("rejects a Toman value whose IRR projection would overflow", () => {
    const tooLarge = Math.floor(Number.MAX_SAFE_INTEGER / 10) + 1
    expect(() => tomanToIrr(asToman(tooLarge))).toThrow(/safe integer/i)
  })
})
