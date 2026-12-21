import { normalizeSearchText } from "@esmaili/catalog-domain"

export type CatalogSearchDocumentView = Readonly<{
  productId: string
  normalizedTitle: string
  normalizedBrand: string
  normalizedCategories: readonly string[]
  normalizedConcerns: readonly string[]
  primaryTokens: readonly string[]
  reviewedAliases: readonly string[]
}>

export type CatalogSearchMatch = Readonly<{
  productId: string
  score: number
}>

const tokens = (value: string) => value.split(" ").filter(Boolean)

export const scoreCatalogSearchDocument = (
  query: string,
  document: CatalogSearchDocumentView,
): number | null => {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return null

  if (document.reviewedAliases.includes(normalizedQuery)) return 10_000

  const queryTokens = tokens(normalizedQuery)
  if (
    !queryTokens.length ||
    queryTokens.some((token) => !document.primaryTokens.includes(token))
  ) {
    return null
  }

  let score = queryTokens.length * 100
  if (document.normalizedTitle === normalizedQuery) score += 5_000
  if (document.normalizedBrand === normalizedQuery) score += 3_500
  if (document.normalizedCategories.includes(normalizedQuery)) score += 3_000
  if (document.normalizedConcerns.includes(normalizedQuery)) score += 3_000

  const titleTokens = new Set(tokens(document.normalizedTitle))
  const brandTokens = new Set(tokens(document.normalizedBrand))
  const categoryTokens = new Set(document.normalizedCategories.flatMap(tokens))
  const concernTokens = new Set(document.normalizedConcerns.flatMap(tokens))
  for (const token of queryTokens) {
    if (titleTokens.has(token)) score += 40
    if (brandTokens.has(token)) score += 25
    if (categoryTokens.has(token)) score += 15
    if (concernTokens.has(token)) score += 15
  }

  return score
}

export const rankCatalogSearchDocuments = (
  query: string,
  documents: readonly CatalogSearchDocumentView[],
): CatalogSearchMatch[] =>
  documents
    .flatMap((document) => {
      const score = scoreCatalogSearchDocument(query, document)
      return score === null ? [] : [{ productId: document.productId, score }]
    })
    .sort(
      (left, right) =>
        right.score - left.score || left.productId.localeCompare(right.productId),
    )
