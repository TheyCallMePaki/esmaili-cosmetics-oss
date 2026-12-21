import { describe, expect, it } from "vitest"
import {
  createSearchDocument,
  matchesSearchDocument,
  normalizeSearchText,
} from "./search"

describe("catalog search normalization", () => {
  it("normalizes Arabic variants, marks, tatweel, spacing, and case", () => {
    expect(normalizeSearchText("  كِرِمــ يَک  ")).toBe("کرم یک")
    expect(normalizeSearchText("ضد‌آفتاب  SPF-50")).toBe("ضد آفتاب spf 50")
  })

  it("normalizes Persian, Arabic, and Latin digits to one form", () => {
    expect(normalizeSearchText("کرم ۱۲۳ ١٢٣ 123")).toBe("کرم 123 123 123")
  })

  it("matches primary text without fuzzy typo expansion", () => {
    const document = createSearchDocument(["ضد آفتاب پوست حساس"], [])

    expect(matchesSearchDocument("آفتاب حساس", document)).toBe(true)
    expect(matchesSearchDocument("ضدافتاب", document)).toBe(false)
    expect(matchesSearchDocument("sunscren", document)).toBe(false)
  })

  it("matches Finglish and typo forms only when the full alias was reviewed", () => {
    const document = createSearchDocument(
      ["ضد آفتاب پوست حساس"],
      ["zede aftab", "ضدافتاب"],
    )

    expect(matchesSearchDocument("zede aftab", document)).toBe(true)
    expect(matchesSearchDocument("ضدافتاب", document)).toBe(true)
    expect(matchesSearchDocument("zede", document)).toBe(false)
  })
})
