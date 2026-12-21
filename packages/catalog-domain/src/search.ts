const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹"
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩"

const normalizeDigit = (digit: string): string => {
  const persianIndex = PERSIAN_DIGITS.indexOf(digit)
  if (persianIndex >= 0) return String(persianIndex)

  const arabicIndex = ARABIC_DIGITS.indexOf(digit)
  return arabicIndex >= 0 ? String(arabicIndex) : digit
}

export const normalizeSearchText = (input: string): string =>
  input
    .normalize("NFKC")
    .replace(/[۰-۹٠-٩]/gu, normalizeDigit)
    .replace(/[يى]/gu, "ی")
    .replace(/ك/gu, "ک")
    .replace(/[ۀة]/gu, "ه")
    .replace(/ـ/gu, "")
    .replace(/\p{M}+/gu, "")
    .replace(/[\u200c\u200d]/gu, " ")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ")

export type SearchDocument = Readonly<{
  primaryTexts: readonly string[]
  primaryTokens: readonly string[]
  reviewedAliases: readonly string[]
}>

const uniqueNonEmpty = (values: readonly string[]): string[] =>
  [...new Set(values.map(normalizeSearchText).filter(Boolean))]

export const createSearchDocument = (
  primaryValues: readonly string[],
  reviewedAliases: readonly string[],
): SearchDocument => {
  const primaryTexts = uniqueNonEmpty(primaryValues)
  const primaryTokens = [...new Set(primaryTexts.flatMap((value) => value.split(" ")))]

  return {
    primaryTexts,
    primaryTokens,
    reviewedAliases: uniqueNonEmpty(reviewedAliases),
  }
}

export const matchesSearchDocument = (query: string, document: SearchDocument): boolean => {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return false

  if (document.reviewedAliases.includes(normalizedQuery)) return true

  const queryTokens = normalizedQuery.split(" ")
  return queryTokens.every((token) => document.primaryTokens.includes(token))
}
