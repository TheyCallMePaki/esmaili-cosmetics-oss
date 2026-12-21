import {
  AVAILABILITY_STATES,
  type AvailabilityState,
  type CatalogCardDto,
  type CatalogDiscoveryPageDto,
  type CatalogFacetValueDto,
  type CatalogImageDto,
  type CatalogProductDto,
  type CatalogReviewDto,
  type CatalogSuggestionDto,
  type CatalogVariantDto,
  REVIEW_VERIFICATION_STATES,
  type ReviewVerificationState,
} from "@esmaili/catalog-domain"

// Every public response is rebuilt field by field, so nothing the backend adds
// later reaches a page by accident and a malformed payload fails closed.
export class CatalogDtoError extends Error {}

type Json = unknown
const HANDLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const MAX_TEXT = 500

const fail = (path: string): never => {
  throw new CatalogDtoError(`invalid catalog DTO at ${path}`)
}

const record = (value: Json, path: string): Record<string, Json> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, Json>)
    : fail(path)

const list = (value: Json, path: string, max = 1_000): readonly Json[] =>
  Array.isArray(value) && value.length <= max ? value : fail(path)

const text = (value: Json, path: string, { allowEmpty = false } = {}): string =>
  typeof value === "string" && value.length <= MAX_TEXT && (allowEmpty || value.trim())
    ? value
    : fail(path)

const handle = (value: Json, path: string): string =>
  typeof value === "string" && HANDLE_PATTERN.test(value) ? value : fail(path)

const count = (value: Json, path: string, minimum = 0): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= minimum ? value : fail(path)

const named = (value: Json, path: string) => {
  const input = record(value, path)
  return { handle: handle(input.handle, `${path}.handle`), name: text(input.name, `${path}.name`) }
}

const image = (value: Json, path: string, mediaOrigin: string): CatalogImageDto => {
  const input = record(value, path)
  const sources = list(input.sources, `${path}.sources`, 16).map((entry, index) => {
    const source = record(entry, `${path}.sources[${index}]`)
    const src = text(source.src, `${path}.sources[${index}].src`)
    let url: URL
    try {
      url = new URL(src)
    } catch {
      return fail(`${path}.sources[${index}].src`)
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin !== mediaOrigin) {
      fail(`${path}.sources[${index}].src`)
    }
    const type: "image/avif" | "image/webp" =
      source.type === "image/avif" || source.type === "image/webp" ? source.type : fail(`${path}.sources[${index}].type`)
    return { src: url.toString(), type, width: count(source.width, `${path}.sources[${index}].width`, 1) }
  })
  if (!sources.length) fail(`${path}.sources`)
  return {
    alt: text(input.alt, `${path}.alt`, { allowEmpty: true }),
    width: count(input.width, `${path}.width`, 1),
    height: count(input.height, `${path}.height`, 1),
    sources,
  }
}

const availability = (value: Json, path: string): AvailabilityState =>
  AVAILABILITY_STATES.includes(value as AvailabilityState) ? (value as AvailabilityState) : fail(path)

const variantDto = (value: Json, path: string): CatalogVariantDto => {
  const variant = record(value, path)
  const price = record(variant.price, `${path}.price`)
  const options = record(variant.options, `${path}.options`)
  if (price.currency !== "TOMAN") fail(`${path}.price.currency`)
  return {
    id: text(variant.id, `${path}.id`),
    sku: text(variant.sku, `${path}.sku`),
    title: text(variant.title, `${path}.title`, { allowEmpty: true }),
    options: Object.fromEntries(
      Object.entries(options).map(([key, entry]) => [text(key, `${path}.options`), text(entry, `${path}.options.${key}`)]),
    ),
    price: {
      currency: "TOMAN",
      sellingPriceToman: count(price.sellingPriceToman, `${path}.price.sellingPriceToman`),
      compareAtPriceToman:
        price.compareAtPriceToman === null ? null : count(price.compareAtPriceToman, `${path}.price.compareAtPriceToman`),
    },
    availability: availability(variant.availability, `${path}.availability`),
  }
}

const card = (value: Json, path: string, mediaOrigin: string): CatalogCardDto => {
  const input = record(value, path)
  return {
    id: text(input.id, `${path}.id`),
    handle: handle(input.handle, `${path}.handle`),
    title: text(input.title, `${path}.title`),
    brand: named(input.brand, `${path}.brand`),
    concerns: list(input.concerns, `${path}.concerns`, 50).map((entry, index) => named(entry, `${path}.concerns[${index}]`)),
    primaryImage: image(input.primaryImage, `${path}.primaryImage`, mediaOrigin),
    selectedVariant: variantDto(input.selectedVariant, `${path}.selectedVariant`),
  }
}

export const parseFacetValues = (value: Json, path: string): CatalogFacetValueDto[] =>
  list(value, path).map((entry, index) => ({
    ...named(entry, `${path}[${index}]`),
    count: count(record(entry, `${path}[${index}]`).count, `${path}[${index}].count`),
  }))

const suggestions = (value: Json, path: string, kind: CatalogSuggestionDto["kind"]) =>
  list(value, path, 8).map((entry, index) => {
    if (record(entry, `${path}[${index}]`).kind !== kind) fail(`${path}[${index}].kind`)
    return { kind, ...named(entry, `${path}[${index}]`) }
  })

export const parseDiscoveryPage = (value: Json, mediaOrigin: string): CatalogDiscoveryPageDto => {
  const input = record(value, "page")
  const facets = record(input.facets, "facets")
  const attributes = record(facets.attributes, "facets.attributes")
  const suggestionGroups = record(input.suggestions, "suggestions")
  return {
    products: list(input.products, "products", 48).map((entry, index) => card(entry, `products[${index}]`, mediaOrigin)),
    total: count(input.total, "total"),
    page: count(input.page, "page", 1),
    pageSize: count(input.pageSize, "pageSize", 1),
    pageCount: count(input.pageCount, "pageCount"),
    facets: {
      brands: parseFacetValues(facets.brands, "facets.brands"),
      categories: parseFacetValues(facets.categories, "facets.categories"),
      concerns: parseFacetValues(facets.concerns, "facets.concerns"),
      attributes: Object.fromEntries(
        Object.entries(attributes).map(([code, entries]) => [
          text(code, "facets.attributes"),
          list(entries, `facets.attributes.${code}`).map((entry, index) => {
            const attribute = record(entry, `facets.attributes.${code}[${index}]`)
            return {
              value: text(attribute.value, `facets.attributes.${code}[${index}].value`),
              label: text(attribute.label, `facets.attributes.${code}[${index}].label`),
              count: count(attribute.count, `facets.attributes.${code}[${index}].count`),
            }
          }),
        ]),
      ),
    },
    suggestions: {
      brands: suggestions(suggestionGroups.brands, "suggestions.brands", "brand"),
      categories: suggestions(suggestionGroups.categories, "suggestions.categories", "category"),
      concerns: suggestions(suggestionGroups.concerns, "suggestions.concerns", "concern"),
    },
  }
}

const MAX_REVIEW_TEXT = 4_000

const isoDate = (value: Json, path: string): string =>
  typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? value : fail(path)

const reviewDto = (value: Json, path: string): CatalogReviewDto => {
  const input = record(value, path)
  const reply = input.officialReply === null ? null : record(input.officialReply, `${path}.officialReply`)
  const longText = (entry: Json, at: string) =>
    typeof entry === "string" && entry.trim() && entry.length <= MAX_REVIEW_TEXT ? entry : fail(at)
  return {
    id: text(input.id, `${path}.id`),
    displayName: text(input.displayName, `${path}.displayName`),
    text: longText(input.text, `${path}.text`),
    createdAt: isoDate(input.createdAt, `${path}.createdAt`),
    verification: REVIEW_VERIFICATION_STATES.includes(input.verification as ReviewVerificationState)
      ? (input.verification as ReviewVerificationState)
      : fail(`${path}.verification`),
    officialReply: reply
      ? { text: longText(reply.text, `${path}.officialReply.text`), createdAt: isoDate(reply.createdAt, `${path}.officialReply.createdAt`) }
      : null,
  }
}

export const parseProductDetail = (value: Json, mediaOrigin: string): CatalogProductDto => {
  const input = record(value, "product")
  const related = record(input.related, "product.related")
  const variants = list(input.variants, "product.variants", 50)
  if (!variants.length) fail("product.variants")
  return {
    ...card(input, "product", mediaOrigin),
    gallery: list(input.gallery, "product.gallery", 12).map((entry, index) =>
      image(entry, `product.gallery[${index}]`, mediaOrigin),
    ),
    textureScale: list(input.textureScale, "product.textureScale", 6).map((entry, index) => {
      const item = record(entry, `product.textureScale[${index}]`)
      const kind: "texture" | "scale" =
        item.kind === "texture" || item.kind === "scale" ? item.kind : fail(`product.textureScale[${index}].kind`)
      return { kind, image: image(item.image, `product.textureScale[${index}].image`, mediaOrigin) }
    }),
    variants: variants.map((entry, index) => variantDto(entry, `product.variants[${index}]`)),
    facts: list(input.facts, "product.facts", 60).map((entry, index) => {
      const fact = record(entry, `product.facts[${index}]`)
      const reviewState: "reviewed" | "source_recorded" =
        fact.reviewState === "reviewed" || fact.reviewState === "source_recorded"
          ? fact.reviewState
          : fail(`product.facts[${index}].reviewState`)
      return {
        label: text(fact.label, `product.facts[${index}].label`),
        value: text(fact.value, `product.facts[${index}].value`),
        reviewState,
      }
    }),
    reviews: list(input.reviews, "product.reviews", 200).map((entry, index) => reviewDto(entry, `product.reviews[${index}]`)),
    related: {
      samePurpose: list(related.samePurpose, "product.related.samePurpose", 2).map((entry, index) =>
        card(entry, `product.related.samePurpose[${index}]`, mediaOrigin),
      ),
      sameBrand: related.sameBrand === null ? null : card(related.sameBrand, "product.related.sameBrand", mediaOrigin),
    },
  }
}
