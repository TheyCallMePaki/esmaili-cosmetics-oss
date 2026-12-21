import { faDateTime, faDigits, faNumber } from "../persian"

describe("Persian display helpers", () => {
  it("shows Solar Hijri date and Tehran time in Persian digits", () => {
    const shown = faDateTime("2026-09-20T10:00:00.000Z")
    expect(shown).toContain("۲۹ شهریور ۱۴۰۵")
    expect(shown).toContain("۱۳:۳۰")
    expect(shown).not.toMatch(/[0-9]/)
  })

  it("shows nothing for a missing or invalid date", () => {
    expect(faDateTime(null)).toBe("—")
    expect(faDateTime("not a date")).toBe("—")
  })

  it("groups numbers with Persian digits", () => {
    expect(faNumber(1280)).toBe("۱٬۲۸۰")
  })

  it("converts every Latin digit in a string", () => {
    expect(faDigits("320×240")).toBe("۳۲۰×۲۴۰")
    expect(faDigits(7)).toBe("۷")
  })
})
