import { render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { parseCatalogUrl } from "@/lib/catalog/filter-url"
import { discoveryPage } from "@/test/catalog-fixtures"
import BrandPage, { generateMetadata as brandMetadata } from "./brands/[handle]/page"
import BrandsPage from "./brands/page"
import CategoryPage from "./categories/[handle]/page"
import ConcernPage from "./concerns/[handle]/page"
import SearchPage, { generateMetadata as searchMetadata } from "./search/page"
import SalePage from "./shop/sale/page"
import ShopPage, { generateMetadata as shopMetadata } from "./shop/page"

const loadListing = vi.fn()
const loadTaxonomy = vi.fn()
const loadTaxonomyEntry = vi.fn()

vi.mock("@/lib/catalog/queries", () => ({
  loadListing: (...args: unknown[]) => loadListing(...args),
  loadTaxonomy: (...args: unknown[]) => loadTaxonomy(...args),
  loadTaxonomyEntry: (...args: unknown[]) => loadTaxonomyEntry(...args),
  canonicalListingState: (request: { raw: Record<string, string>; mode: "listing" | "search" }) =>
    parseCatalogUrl(request.raw, request.mode),
}))

class NotFoundSignal extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundSignal("not found")
  },
  useRouter: () => ({ push: vi.fn() }),
}))

const params = <T,>(value: T) => Promise.resolve(value)

beforeEach(() => {
  loadListing.mockReset()
  loadTaxonomy.mockReset()
  loadTaxonomyEntry.mockReset()
  loadListing.mockImplementation(async (request: { raw: Record<string, string>; mode: "listing" | "search" }) => ({
    state: parseCatalogUrl(request.raw, request.mode),
    page: discoveryPage(),
  }))
})

describe("shop routes", () => {
  it("lists all products from the products endpoint", async () => {
    render(await ShopPage({ searchParams: params({}) }))
    expect(loadListing).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "products", basePath: "/shop", mode: "listing" }))
    expect(screen.getByRole("heading", { level: 1, name: "همه محصولات" })).toBeInTheDocument()
  })

  it("indexes the plain listing and not its filtered or sorted variants", async () => {
    expect((await shopMetadata({ searchParams: params({}) })).robots).toEqual({ index: true, follow: true })
    expect((await shopMetadata({ searchParams: params({ brand: "cinere" }) })).robots).toEqual({ index: false, follow: true })
    expect((await shopMetadata({ searchParams: params({}) })).alternates).toEqual({ canonical: "/shop" })
  })

  it("keeps Sale honest and empty without inventing merchandising", async () => {
    loadListing.mockResolvedValue({ state: parseCatalogUrl({}, "listing"), page: discoveryPage({ products: [], total: 0, pageCount: 0 }) })
    render(await SalePage({ searchParams: params({}) }))
    expect(loadListing).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "sale" }))
    expect(screen.getByRole("status")).toHaveTextContent("در حال حاضر محصول حراجی نداریم")
    expect(document.body).not.toHaveTextContent(/٪|درصد|تخفیف ویژه/u)
  })
})

describe("taxonomy routes", () => {
  it("renders a brand page with only its name above the results", async () => {
    loadTaxonomyEntry.mockResolvedValue({ handle: "cinere", name: "Cinere", count: 3 })
    render(await BrandPage({ params: params({ handle: "cinere" }), searchParams: params({}) }))
    expect(loadListing).toHaveBeenCalledWith(
      expect.objectContaining({ basePath: "/brands/cinere", locked: "brand", fixed: { brand: "cinere" } }),
    )
    expect(screen.getByRole("heading", { level: 1, name: "Cinere" })).toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "برند" })).not.toBeInTheDocument()
  })

  it("returns not found for an unknown or malformed handle without listing", async () => {
    loadTaxonomyEntry.mockResolvedValue(null)
    await expect(BrandPage({ params: params({ handle: "missing" }), searchParams: params({}) })).rejects.toBeInstanceOf(NotFoundSignal)
    await expect(BrandPage({ params: params({ handle: "../x" }), searchParams: params({}) })).rejects.toBeInstanceOf(NotFoundSignal)
    expect(loadListing).not.toHaveBeenCalled()
    expect(loadTaxonomyEntry).toHaveBeenCalledTimes(1)
  })

  it("titles brand metadata from the public brand name", async () => {
    loadTaxonomyEntry.mockResolvedValue({ handle: "cinere", name: "Cinere", count: 3 })
    expect((await brandMetadata({ params: params({ handle: "cinere" }), searchParams: params({}) })).title).toBe("Cinere")
  })

  it("renders a category page with links to the other categories", async () => {
    loadTaxonomyEntry.mockResolvedValue({ handle: "skin-care", name: "مراقبت پوست", count: 5 })
    render(await CategoryPage({ params: params({ handle: "skin-care" }), searchParams: params({}) }))
    expect(screen.getByRole("heading", { level: 1, name: "مراقبت پوست" })).toBeInTheDocument()
    expect(loadListing).toHaveBeenCalledWith(expect.objectContaining({ locked: "category", fixed: { category: "skin-care" } }))
  })

  it("puts only a one-line professional-care note under a concern title", async () => {
    loadTaxonomyEntry.mockResolvedValue({ handle: "dryness", name: "خشکی", count: 4 })
    render(await ConcernPage({ params: params({ handle: "dryness" }), searchParams: params({}) }))
    const heading = screen.getByRole("heading", { level: 1, name: "خشکی" })
    const note = screen.getByText(/پزشک/u)
    const results = screen.getByRole("list", { name: "محصولات" })
    expect(heading.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(note.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("lists the brand directory from public taxonomy", async () => {
    loadTaxonomy.mockResolvedValue([{ handle: "cinere", name: "Cinere", count: 3 }])
    render(await BrandsPage())
    const list = screen.getByRole("list", { name: "برندها" })
    expect(within(list).getByRole("link", { name: "Cinere (۳ محصول)" })).toHaveAttribute("href", "/brands/cinere")
  })
})

describe("search route", () => {
  it("asks for a query instead of calling the backend when q is missing", async () => {
    render(await SearchPage({ searchParams: params({}) }))
    expect(loadListing).not.toHaveBeenCalled()
    expect(screen.getByRole("heading", { level: 1, name: "جست‌وجو" })).toBeInTheDocument()
    expect(screen.getAllByRole("search").length).toBeGreaterThan(0)
  })

  it("shows results for the query with grouped suggestions above them", async () => {
    loadListing.mockResolvedValue({
      state: parseCatalogUrl({ q: "سینره" }, "search"),
      page: discoveryPage({
        suggestions: {
          brands: [{ kind: "brand", handle: "cinere", name: "Cinere" }],
          categories: [],
          concerns: [{ kind: "concern", handle: "dryness", name: "خشکی" }],
        },
      }),
    })
    render(await SearchPage({ searchParams: params({ q: "سینره" }) }))
    expect(loadListing).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "search", mode: "search" }))
    const heading = screen.getByRole("heading", { level: 1 })
    expect(heading).toHaveTextContent("نتایج برای «سینره»")
    expect(heading.querySelector("bdi")).toHaveTextContent("سینره")
    const suggestions = screen.getByRole("navigation", { name: "پیشنهادها" })
    expect(within(suggestions).getByRole("link", { name: "برند: Cinere" })).toHaveAttribute("href", "/brands/cinere")
    expect(within(suggestions).getByRole("link", { name: "کاربرد: خشکی" })).toHaveAttribute("href", "/concerns/dryness")
  })

  it("is never indexed", async () => {
    expect((await searchMetadata({ searchParams: params({ q: "کرم" }) })).robots).toEqual({ index: false, follow: true })
  })
})
