import { describe, expect, it } from "vitest"
import { availabilityLabel, formatNumber, formatToman, legitimatePriorPrice, sizeLabel } from "./format"

describe("catalog display formatting", () => {
  it("writes Toman prices with Persian digits, grouping, and the unit", () => {
    expect(formatToman(480_000)).toBe("۴۸۰٬۰۰۰ تومان")
    expect(formatNumber(12)).toBe("۱۲")
  })

  it("names every stock state in words", () => {
    expect(availabilityLabel("in_stock")).toBe("موجود")
    expect(availabilityLabel("low_stock")).toBe("موجودی محدود")
    expect(availabilityLabel("out_of_stock")).toBe("ناموجود")
  })

  it("shows a prior price only when it is higher than the selling price", () => {
    expect(legitimatePriorPrice({ currency: "TOMAN", sellingPriceToman: 100, compareAtPriceToman: 150 })).toBe(150)
    expect(legitimatePriorPrice({ currency: "TOMAN", sellingPriceToman: 100, compareAtPriceToman: 100 })).toBeNull()
    expect(legitimatePriorPrice({ currency: "TOMAN", sellingPriceToman: 100, compareAtPriceToman: 80 })).toBeNull()
    expect(legitimatePriorPrice({ currency: "TOMAN", sellingPriceToman: 100, compareAtPriceToman: null })).toBeNull()
  })

  it("labels a variant by its option values and omits a default placeholder", () => {
    expect(sizeLabel({ options: { حجم: "۵۰ میلی‌لیتر" }, title: "۵۰ میلی‌لیتر" })).toBe("۵۰ میلی‌لیتر")
    expect(sizeLabel({ options: { حجم: "۵۰ میلی‌لیتر", رنگ: "روشن" }, title: "x" })).toBe("۵۰ میلی‌لیتر · روشن")
    expect(sizeLabel({ options: {}, title: "Default variant" })).toBeNull()
  })
})
