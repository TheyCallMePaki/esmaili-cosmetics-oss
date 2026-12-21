import type { AvailabilityState, CatalogPriceDto, CatalogVariantDto } from "@esmaili/catalog-domain"

const persianNumber = new Intl.NumberFormat("fa-IR", { useGrouping: true })

export const formatNumber = (value: number) => persianNumber.format(value)

export const formatToman = (value: number) => `${formatNumber(value)} تومان`

const AVAILABILITY_LABELS: Readonly<Record<AvailabilityState, string>> = {
  in_stock: "موجود",
  low_stock: "موجودی محدود",
  out_of_stock: "ناموجود",
}

export const availabilityLabel = (state: AvailabilityState) => AVAILABILITY_LABELS[state]

// A former price is shown only when the stored comparison is genuinely higher;
// anything else would be an invented discount.
export const legitimatePriorPrice = (price: CatalogPriceDto): number | null =>
  price.compareAtPriceToman !== null && price.compareAtPriceToman > price.sellingPriceToman
    ? price.compareAtPriceToman
    : null

export const sizeLabel = (variant: Pick<CatalogVariantDto, "options" | "title">): string | null => {
  const values = Object.values(variant.options).filter((value) => value.trim())
  return values.length ? values.join(" · ") : null
}

// The variant picker is labelled by what varies (M11): the one option every
// variant shares, such as «حجم», or a neutral word when variants differ in shape.
export const variantDimension = (variants: readonly Pick<CatalogVariantDto, "options">[]): string => {
  const keys = new Set(variants.flatMap((variant) => Object.keys(variant.options)))
  const [only] = keys
  return keys.size === 1 && only && variants.every((variant) => variant.options[only]?.trim()) ? only : "گزینه"
}

export const variantLabel = (variant: Pick<CatalogVariantDto, "options" | "title">): string =>
  sizeLabel(variant) ?? variant.title

// Review dates are shown in the Iranian calendar, as shoppers read them.
const persianDate = new Intl.DateTimeFormat("fa-IR", { dateStyle: "long", timeZone: "Asia/Tehran" })

export const formatPersianDate = (iso: string) => persianDate.format(new Date(iso))
