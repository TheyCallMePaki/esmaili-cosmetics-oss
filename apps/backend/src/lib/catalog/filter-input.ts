import type { CatalogFilterInput } from "@esmaili/catalog-domain"
import { normalizeSearchText } from "@esmaili/catalog-domain"
import { MedusaError } from "@medusajs/framework/utils"

export const MAX_CATALOG_QUERY_CODE_POINTS = 120
export const MAX_CATALOG_PAGE_SIZE = 48
export const MAX_CATALOG_FACETS_PER_FILTER = 20
export const MAX_CATALOG_ATTRIBUTE_FILTERS = 20
export const DEFAULT_CATALOG_PAGE_SIZE = 24

const ALLOWED_QUERY_KEYS = new Set([
  "q",
  "category",
  "brand",
  "concern",
  "attribute",
  "min_price",
  "max_price",
  "availability",
  "sort",
  "page",
  "page_size",
])
const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const ATTRIBUTE_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/u
const ATTRIBUTE_VALUE_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u

const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
}

const values = (name: string, raw: unknown): string[] => {
  if (raw === undefined) return []
  if (typeof raw === "string") return [raw]
  if (Array.isArray(raw) && raw.every((value) => typeof value === "string")) {
    return raw
  }
  return invalid(`${name} must be a string or repeated string parameter`)
}

const scalar = (name: string, raw: unknown): string | undefined => {
  const parsed = values(name, raw)
  if (parsed.length > 1) invalid(`${name} must not be repeated`)
  return parsed[0]
}

const normalizedHandleList = (name: string, raw: unknown): string[] => {
  const parsed = [...new Set(values(name, raw).map((value) => value.trim()))]
  if (parsed.length > MAX_CATALOG_FACETS_PER_FILTER) {
    invalid(`${name} exceeds the supported facet count`)
  }
  if (parsed.some((value) => !HANDLE_PATTERN.test(value))) {
    invalid(`${name} contains an invalid handle`)
  }
  return parsed
}

const positiveInteger = (
  name: string,
  raw: unknown,
  defaultValue: number,
  maximum: number,
) => {
  const value = scalar(name, raw)
  if (value === undefined) return defaultValue
  if (!/^[1-9]\d*$/u.test(value)) invalid(`${name} must be a positive integer`)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed > maximum) {
    invalid(`${name} exceeds the supported maximum`)
  }
  return parsed
}

const nonNegativeInteger = (name: string, raw: unknown) => {
  const value = scalar(name, raw)
  if (value === undefined) return undefined
  if (!/^\d+$/u.test(value)) invalid(`${name} must be a non-negative integer`)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) invalid(`${name} exceeds the safe integer range`)
  return parsed
}

const parseAttributes = (
  raw: unknown,
): Readonly<Record<string, readonly string[]>> | undefined => {
  const entries = values("attribute", raw)
  if (!entries.length) return undefined
  if (entries.length > MAX_CATALOG_ATTRIBUTE_FILTERS) {
    invalid("attribute exceeds the supported facet count")
  }

  const attributes = new Map<string, Set<string>>()
  for (const entry of entries) {
    const separator = entry.indexOf(":")
    const code = entry.slice(0, separator)
    const value = entry.slice(separator + 1)
    if (
      separator <= 0 ||
      !ATTRIBUTE_CODE_PATTERN.test(code) ||
      !ATTRIBUTE_VALUE_PATTERN.test(value)
    ) {
      invalid("attribute must use the reviewed code:value format")
    }
    const existing = attributes.get(code) ?? new Set<string>()
    existing.add(value)
    attributes.set(code, existing)
  }

  return Object.fromEntries(
    [...attributes.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([code, entries]) => [code, [...entries].sort()]),
  )
}

export const parseCatalogFilterInput = (
  raw: Readonly<Record<string, unknown>>,
): CatalogFilterInput => {
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_QUERY_KEYS.has(key)) {
      invalid(`unsupported catalog query parameter: ${key}`)
    }
  }

  const rawQuery = scalar("q", raw.q)
  const query = rawQuery?.normalize("NFKC").trim()
  if (query !== undefined) {
    if (
      !query ||
      [...query].length > MAX_CATALOG_QUERY_CODE_POINTS ||
      CONTROL_CHARACTER_PATTERN.test(query) ||
      !normalizeSearchText(query)
    ) {
      invalid("catalog search query is empty, too long, or unsupported")
    }
  }

  const category = normalizedHandleList("category", raw.category)
  const brand = normalizedHandleList("brand", raw.brand)
  const concern = normalizedHandleList("concern", raw.concern)
  const attributes = parseAttributes(raw.attribute)
  const minimumPriceToman = nonNegativeInteger("min_price", raw.min_price)
  const maximumPriceToman = nonNegativeInteger("max_price", raw.max_price)
  if (
    minimumPriceToman !== undefined &&
    maximumPriceToman !== undefined &&
    minimumPriceToman > maximumPriceToman
  ) {
    invalid("catalog price range minimum exceeds maximum")
  }

  const availability = scalar("availability", raw.availability)
  if (
    availability !== undefined &&
    !["available", "in_stock", "low_stock", "out_of_stock"].includes(availability)
  ) {
    invalid("availability is unsupported")
  }

  const sort = scalar("sort", raw.sort) ?? (query ? "relevance" : "newest")
  if (!["relevance", "newest", "price_asc", "price_desc"].includes(sort)) {
    invalid("sort is unsupported")
  }

  return {
    ...(query ? { query } : {}),
    ...(category.length ? { category } : {}),
    ...(brand.length ? { brand } : {}),
    ...(concern.length ? { concern } : {}),
    ...(attributes ? { attributes } : {}),
    ...(minimumPriceToman === undefined ? {} : { minimumPriceToman }),
    ...(maximumPriceToman === undefined ? {} : { maximumPriceToman }),
    ...(availability
      ? { availability: availability as CatalogFilterInput["availability"] }
      : {}),
    sort: sort as NonNullable<CatalogFilterInput["sort"]>,
    page: positiveInteger("page", raw.page, 1, 10_000),
    pageSize: positiveInteger(
      "page_size",
      raw.page_size,
      DEFAULT_CATALOG_PAGE_SIZE,
      MAX_CATALOG_PAGE_SIZE,
    ),
  }
}
