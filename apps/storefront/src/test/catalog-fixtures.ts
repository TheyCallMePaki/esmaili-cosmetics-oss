import type { CatalogCardDto, CatalogDiscoveryPageDto, CatalogImageDto, CatalogProductDto } from "@esmaili/catalog-domain"

const MEDIA = "http://backend.test:9000/catalog-media/prod_a"

export const productCard = (overrides: Partial<CatalogCardDto> = {}): CatalogCardDto => ({
  id: "prod_a",
  handle: "cinere-hydrating-cream",
  title: "کرم آبرسان سینره",
  brand: { handle: "cinere", name: "Cinere" },
  concerns: [{ handle: "dryness", name: "خشکی" }],
  primaryImage: {
    alt: "کرم آبرسان سینره",
    width: 960,
    height: 960,
    sources: [
      { src: `${MEDIA}/320.avif`, type: "image/avif", width: 320 },
      { src: `${MEDIA}/640.avif`, type: "image/avif", width: 640 },
      { src: `${MEDIA}/320.webp`, type: "image/webp", width: 320 },
      { src: `${MEDIA}/640.webp`, type: "image/webp", width: 640 },
    ],
  },
  selectedVariant: {
    id: "variant_a",
    sku: "CIN-001",
    title: "۵۰ میلی‌لیتر",
    options: { حجم: "۵۰ میلی‌لیتر" },
    price: { currency: "TOMAN", sellingPriceToman: 480_000, compareAtPriceToman: null },
    availability: "in_stock",
  },
  ...overrides,
})

export const discoveryPage = (
  overrides: Partial<Omit<CatalogDiscoveryPageDto, "products">> & { products?: readonly unknown[] } = {},
): CatalogDiscoveryPageDto =>
  ({
    products: [productCard()],
    total: 1,
    page: 1,
    pageSize: 24,
    pageCount: 1,
    facets: {
      brands: [{ handle: "cinere", name: "Cinere", count: 1 }],
      categories: [{ handle: "skin-care", name: "مراقبت پوست", count: 1 }],
      concerns: [{ handle: "dryness", name: "خشکی", count: 1 }],
      attributes: {},
    },
    suggestions: { brands: [], categories: [], concerns: [] },
    ...overrides,
  }) as CatalogDiscoveryPageDto

export const catalogImage = (name: string, alt: string): CatalogImageDto => ({
  alt,
  width: 960,
  height: 960,
  sources: [
    { src: `${MEDIA}/${name}-320.avif`, type: "image/avif", width: 320 },
    { src: `${MEDIA}/${name}-320.webp`, type: "image/webp", width: 320 },
  ],
})

export const productDetail = (overrides: Partial<CatalogProductDto> = {}): CatalogProductDto => {
  const card = productCard()
  const large = {
    ...card.selectedVariant,
    id: "variant_b",
    sku: "CIN-002",
    title: "۱۰۰ میلی‌لیتر",
    options: { حجم: "۱۰۰ میلی‌لیتر" },
    price: { currency: "TOMAN" as const, sellingPriceToman: 820_000, compareAtPriceToman: null },
    availability: "low_stock" as const,
  }
  const soldOut = {
    ...card.selectedVariant,
    id: "variant_c",
    sku: "CIN-003",
    title: "۲۰۰ میلی‌لیتر",
    options: { حجم: "۲۰۰ میلی‌لیتر" },
    price: { currency: "TOMAN" as const, sellingPriceToman: 1_400_000, compareAtPriceToman: null },
    availability: "out_of_stock" as const,
  }
  return {
    ...card,
    gallery: [card.primaryImage, catalogImage("side", "نمای کناری کرم آبرسان سینره"), catalogImage("back", "")],
    textureScale: [
      { kind: "texture", image: catalogImage("texture", "بافت کرم روی پوست") },
      { kind: "scale", image: catalogImage("scale", "اندازه قوطی در دست") },
    ],
    variants: [card.selectedVariant, large, soldOut],
    facts: [
      { label: "نوع پوست", value: "خشک و معمولی", reviewState: "reviewed" },
      { label: "کشور سازنده", value: "فرانسه", reviewState: "reviewed" },
    ],
    reviews: [
      {
        id: "rev_1",
        displayName: "مریم",
        text: "بافت سبکی دارد و زود جذب می‌شود.",
        createdAt: "2026-09-26T08:00:00.000Z",
        verification: "verified_purchase",
        officialReply: { text: "ممنون از نظر شما.", createdAt: "2026-09-27T08:00:00.000Z" },
      },
      {
        id: "rev_2",
        displayName: "سارا",
        text: "برای زمستان مناسب است.",
        createdAt: "2026-09-20T08:00:00.000Z",
        verification: "unverified",
        officialReply: null,
      },
    ],
    related: {
      samePurpose: [
        productCard({ id: "prod_b", handle: "aquaderm-balm", title: "بالم ترمیم‌کننده", brand: { handle: "aquaderm", name: "Aquaderm" } }),
        productCard({ id: "prod_c", handle: "lafarrerr-serum", title: "سرم آبرسان", brand: { handle: "lafarrerr", name: "Lafarrerr" } }),
      ],
      sameBrand: productCard({ id: "prod_d", handle: "cinere-cleanser", title: "ژل شست‌وشوی سینره" }),
    },
    ...overrides,
  }
}
