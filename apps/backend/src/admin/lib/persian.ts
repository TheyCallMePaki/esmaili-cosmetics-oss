// Display helpers for the operator screens: Solar Hijri dates in Tehran time
// and Persian digits, through `Intl` `fa-IR` (its default calendar is Persian).

const dateTimeFormat = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Asia/Tehran",
})
const numberFormat = new Intl.NumberFormat("fa-IR")
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹"

export const faDateTime = (value: string | Date | null | undefined) => {
  if (value == null) return "—"
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? "—" : dateTimeFormat.format(date)
}

export const faNumber = (value: number) => numberFormat.format(value)

export const faDigits = (value: string | number) =>
  String(value).replace(/[0-9]/gu, (digit) => PERSIAN_DIGITS[Number(digit)])
