import type { CatalogProductDto, CatalogVariantDto } from "@esmaili/catalog-domain"
import type { RawSearchParams } from "./filter-url"

export type ResolvedProductUrl = Readonly<{
  selected: CatalogVariantDto
  // Where a non-canonical request must redirect, or null when it is already canonical.
  canonical: string | null
}>

// The default variant lives on the plain path; any other listed variant is the one
// canonical `variant` parameter. Everything else redirects, so a stale or invented
// variant never renders a price the backend did not list for this product.
export const productPath = (product: Pick<CatalogProductDto, "handle" | "selectedVariant">, variant: Pick<CatalogVariantDto, "id">) =>
  variant.id === product.selectedVariant.id
    ? `/products/${product.handle}`
    : `/products/${product.handle}?variant=${encodeURIComponent(variant.id)}`

export const resolveProductUrl = (product: CatalogProductDto, raw: RawSearchParams): ResolvedProductUrl => {
  const requested = raw.variant
  const variantId = typeof requested === "string" ? requested : undefined
  const selected =
    product.variants.find((variant) => variant.id === variantId) ??
    product.variants.find((variant) => variant.id === product.selectedVariant.id) ??
    product.variants[0]!
  const canonical = productPath(product, selected)
  const keys = Object.keys(raw).filter((key) => raw[key] !== undefined)
  const alreadyCanonical =
    selected.id === product.selectedVariant.id ? keys.length === 0 : keys.length === 1 && variantId === selected.id
  return { selected, canonical: alreadyCanonical ? null : canonical }
}
