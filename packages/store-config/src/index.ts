export const primaryNavigation = [
  { label: "فروشگاه", href: "/shop" },
  { label: "مراقبت پوست", href: "/categories/skincare" },
  { label: "مراقبت مو", href: "/categories/hair-care" },
  { label: "آرایش", href: "/categories/makeup" },
  { label: "برندها", href: "/brands" },
  { label: "راهنماها", href: "/guides" },
  { label: "درباره ما", href: "/about" },
  { label: "خرید حضوری", href: "/contact" },
] as const

export const storeConfig = {
  identity: {
    workingName: "Esmaili Cosmetics",
    isProvisional: true,
  },
  locale: {
    language: "fa",
    locale: "fa-IR",
    direction: "rtl",
  },
  fulfillment: {
    pickup: true,
    tehranDelivery: true,
    nationwide: false,
  },
  contact: {
    phone: null,
    whatsapp: null,
    address: null,
    openingHours: null,
    mapImageUrl: null,
  },
  navigation: primaryNavigation,
} as const

export type StoreConfig = typeof storeConfig
