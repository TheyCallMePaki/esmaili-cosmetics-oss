// Fixture stand-in for the Medusa public catalog API, used only by Playwright.
// It serves synthetic products in the exact public DTO shape so browser tests do
// not need a seeded Medusa database. None of these products or brands are real.
import { createServer } from "node:http"

const PORT = Number(process.env.CATALOG_FIXTURE_PORT ?? 9100)
const KEY = process.env.CATALOG_FIXTURE_KEY ?? "pk_e2e_fixture"
const ORIGIN = `http://127.0.0.1:${PORT}`
const PAGE_SIZE = 24

// A 1x1 lossless WebP (#dcece8, generated with Sharp), so image boxes render without real photos.
const PIXEL = Buffer.from("UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQ9nIXvf+BiOh/AAA=", "base64")

const brands = [
  { handle: "cinere", name: "Cinere" },
  { handle: "lafarrerr", name: "Lafarrerr" },
  { handle: "aquaderm", name: "Aquaderm" },
  { handle: "sanotint", name: "Sanotint" },
]
const categories = [
  { handle: "skin-care", name: "مراقبت پوست" },
  { handle: "cleansers", name: "پاک‌کننده" },
  { handle: "sunscreens", name: "ضدآفتاب" },
  { handle: "hair-care", name: "مراقبت مو" },
]
const concerns = [
  { handle: "dryness", name: "خشکی" },
  { handle: "acne", name: "آکنه" },
  { handle: "sensitivity", name: "حساسیت" },
]
const kinds = [
  { title: "کرم آبرسان", category: [0], concern: [0], size: "۵۰ میلی‌لیتر" },
  { title: "ژل شست‌وشوی صورت", category: [0, 1], concern: [1], size: "۲۰۰ میلی‌لیتر" },
  { title: "کرم ضدآفتاب فاقد چربی", category: [0, 2], concern: [1, 2], size: "۴۰ میلی‌لیتر" },
  { title: "سرم آرام‌بخش", category: [0], concern: [2], size: "۳۰ میلی‌لیتر" },
  { title: "شامپو ملایم", category: [3], concern: [0], size: "۲۵۰ میلی‌لیتر" },
]

const products = Array.from({ length: 30 }, (_, index) => {
  const kind = kinds[index % kinds.length]
  const brand = brands[index % brands.length]
  const id = `prod_${String(index + 1).padStart(2, "0")}`
  return {
    card: {
      id,
      handle: `${brand.handle}-${index + 1}`,
      title: `${kind.title} ${index + 1}`,
      brand,
      concerns: kind.concern.map((position) => concerns[position]),
      primaryImage: {
        alt: `${kind.title} ${brand.name}`,
        width: 960,
        height: 960,
        sources: [320, 640].map((width) => ({ src: `${ORIGIN}/catalog-media/${id}/${width}.webp`, type: "image/webp", width })),
      },
      selectedVariant: {
        id: `variant_${id}`,
        sku: `FIX-${index + 1}`,
        title: kind.size,
        options: { حجم: kind.size },
        price: { currency: "TOMAN", sellingPriceToman: 150_000 + index * 37_000, compareAtPriceToman: null },
        // Products 10, 20 and 30 are sold out: listed muted, never in related slots.
        availability: index % 10 === 9 ? "out_of_stock" : index % 7 === 3 ? "low_stock" : "in_stock",
      },
    },
    categories: kind.category.map((position) => categories[position]),
    createdAt: Date.UTC(2026, 8, 1) + index * 86_400_000,
  }
})

const all = (params, key) => params.getAll(key)
const normalize = (value) => value.normalize("NFKC").toLocaleLowerCase("fa").replace(/\s+/gu, " ").trim()

const facetsOf = (list) => {
  const count = (entries) => {
    const counts = new Map()
    for (const entry of entries) {
      const current = counts.get(entry.handle) ?? { ...entry, count: 0 }
      current.count += 1
      counts.set(entry.handle, current)
    }
    return [...counts.values()].sort((left, right) => left.handle.localeCompare(right.handle))
  }
  return {
    brands: count(list.map((product) => product.card.brand)),
    categories: count(list.flatMap((product) => product.categories)),
    concerns: count(list.flatMap((product) => product.card.concerns)),
    attributes: {},
  }
}

const suggestionsFor = (query) => {
  if (!query) return { brands: [], categories: [], concerns: [] }
  const tokens = normalize(query).split(" ")
  const pick = (kind, entries) =>
    entries
      .filter((entry) => tokens.every((token) => normalize(`${entry.handle} ${entry.name}`).includes(token)))
      .map((entry) => ({ kind, ...entry }))
      .slice(0, 8)
  return { brands: pick("brand", brands), categories: pick("category", categories), concerns: pick("concern", concerns) }
}

const listing = (params, { forceNewest = false, empty = false } = {}) => {
  const query = params.get("q")
  const wanted = (key, values) => {
    const selected = all(params, key)
    return !selected.length || values.some((value) => selected.includes(value))
  }
  const minimum = params.has("min_price") ? Number(params.get("min_price")) : null
  const maximum = params.has("max_price") ? Number(params.get("max_price")) : null
  const matchesQuery = (product) => {
    if (!query) return true
    const haystack = normalize(
      [product.card.title, product.card.brand.name, ...product.categories.map((entry) => entry.name), ...product.card.concerns.map((entry) => entry.name)].join(" "),
    )
    return normalize(query).split(" ").every((token) => haystack.includes(token))
  }
  const filtered = empty
    ? []
    : products.filter(
        (product) =>
          matchesQuery(product) &&
          wanted("brand", [product.card.brand.handle]) &&
          wanted("category", product.categories.map((entry) => entry.handle)) &&
          wanted("concern", product.card.concerns.map((entry) => entry.handle)) &&
          (minimum === null || product.card.selectedVariant.price.sellingPriceToman >= minimum) &&
          (maximum === null || product.card.selectedVariant.price.sellingPriceToman <= maximum) &&
          (params.get("availability") !== "available" || product.card.selectedVariant.availability !== "out_of_stock"),
      )
  const sort = forceNewest ? "newest" : (params.get("sort") ?? "newest")
  const price = (product) => product.card.selectedVariant.price.sellingPriceToman
  const sorted = [...filtered].sort((left, right) =>
    sort === "price_asc" ? price(left) - price(right) : sort === "price_desc" ? price(right) - price(left) : right.createdAt - left.createdAt,
  )
  const page = Number(params.get("page") ?? 1)
  // Mirrors the backend's page_size bound (1 to 48, default 24).
  const requestedSize = Number(params.get("page_size"))
  const size = Number.isInteger(requestedSize) && requestedSize >= 1 && requestedSize <= 48 ? requestedSize : PAGE_SIZE
  return {
    products: sorted.slice((page - 1) * size, page * size).map((product) => product.card),
    total: sorted.length,
    page,
    pageSize: size,
    pageCount: Math.ceil(sorted.length / size),
    facets: facetsOf(filtered),
    suggestions: suggestionsFor(query),
  }
}

const image = (id, name, alt) => ({
  alt,
  width: 960,
  height: 960,
  sources: [320, 640].map((width) => ({ src: `${ORIGIN}/catalog-media/${id}/${name}-${width}.webp`, type: "image/webp", width })),
})

// Product detail: the hydrating creams (products 1, 6, 11, …) come in three sizes, the
// largest sold out; product 1 also has reviews, a store reply, and texture/scale shots.
const detailOf = (product, index) => {
  const { card } = product
  const sizes = index % 5 === 0 ? [["۵۰ میلی‌لیتر", 0, "in_stock"], ["۱۰۰ میلی‌لیتر", 260_000, "low_stock"], ["۲۰۰ میلی‌لیتر", 610_000, "out_of_stock"]] : []
  const variants = sizes.length
    ? sizes.map(([size, extra, availability], position) => ({
        ...card.selectedVariant,
        id: position === 0 ? card.selectedVariant.id : `${card.selectedVariant.id}_${position}`,
        sku: `${card.selectedVariant.sku}-${position}`,
        title: size,
        options: { حجم: size },
        price: { ...card.selectedVariant.price, sellingPriceToman: card.selectedVariant.price.sellingPriceToman + extra },
        availability: position === 0 ? card.selectedVariant.availability : availability,
      }))
    : [card.selectedVariant]
  const available = (candidate) => candidate.card.selectedVariant.availability !== "out_of_stock"
  const others = products.filter((candidate) => candidate.card.id !== card.id && available(candidate))
  const concernHandles = card.concerns.map((concern) => concern.handle)
  const samePurpose = others
    .filter((candidate) => candidate.card.concerns.some((concern) => concernHandles.includes(concern.handle)))
    .slice(0, 2)
  const sameBrand = others.find(
    (candidate) => candidate.card.brand.handle === card.brand.handle && !samePurpose.includes(candidate),
  )
  return {
    ...card,
    gallery: [card.primaryImage, image(card.id, "side", "")],
    textureScale: index === 0 ? [{ kind: "texture", image: image(card.id, "texture", "بافت کرم روی پوست") }, { kind: "scale", image: image(card.id, "scale", "اندازه قوطی در دست") }] : [],
    variants,
    facts: index % 2 === 0 ? [{ label: "نوع پوست", value: "خشک و معمولی", reviewState: "reviewed" }, { label: "زمان مصرف", value: "صبح و شب", reviewState: "reviewed" }] : [],
    reviews: index === 0
      ? [
          { id: "rev_1", displayName: "مریم", text: "بافت سبکی دارد و زود جذب می‌شود.", createdAt: "2026-09-26T08:00:00.000Z", verification: "verified_purchase", officialReply: { text: "ممنون از نظر شما.", createdAt: "2026-09-27T08:00:00.000Z" } },
          { id: "rev_2", displayName: "سارا", text: "برای زمستان مناسب است.", createdAt: "2026-09-20T08:00:00.000Z", verification: "unverified", officialReply: null },
        ]
      : [],
    related: { samePurpose: samePurpose.map((candidate) => candidate.card), sameBrand: sameBrand?.card ?? null },
  }
}

const send = (response, status, body) => {
  response.writeHead(status, { "content-type": "application/json" })
  response.end(JSON.stringify(body))
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", ORIGIN)
  if (url.pathname.startsWith("/catalog-media/")) {
    response.writeHead(200, { "content-type": "image/webp", "cache-control": "no-store" })
    response.end(PIXEL)
    return
  }
  if (url.pathname === "/health") return send(response, 200, { ok: true })
  if (request.headers["x-publishable-api-key"] !== KEY) {
    return send(response, 400, { message: "A valid publishable key is required" })
  }
  const params = url.searchParams
  switch (url.pathname) {
    case "/store/catalog/products":
      return send(response, 200, listing(params))
    case "/store/catalog/search":
      // A reserved query exercises the storefront's error page.
      if (params.get("q") === "خطای-آزمایشی") return send(response, 500, { message: "internal table catalog_x missing" })
      return send(response, 200, listing(params))
    case "/store/catalog/new-arrivals":
      return send(response, 200, listing(params, { forceNewest: true }))
    case "/store/catalog/sale":
    case "/store/catalog/best-sellers":
      return send(response, 200, listing(params, { empty: true }))
    case "/store/catalog/brands":
      return send(response, 200, { brands: facetsOf(products).brands })
    case "/store/catalog/categories":
      return send(response, 200, { categories: facetsOf(products).categories })
    case "/store/catalog/concerns":
      return send(response, 200, { concerns: facetsOf(products).concerns })
    default: {
      const handle = url.pathname.match(/^\/store\/catalog\/products\/([a-z0-9-]+)$/u)?.[1]
      const index = products.findIndex((product) => product.card.handle === handle)
      if (index >= 0) return send(response, 200, { product: detailOf(products[index], index) })
      return send(response, 404, { message: "Not found" })
    }
  }
}).listen(PORT, "127.0.0.1")
