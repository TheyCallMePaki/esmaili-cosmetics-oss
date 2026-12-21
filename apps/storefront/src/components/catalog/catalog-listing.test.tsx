import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import ErrorPage from "@/app/error"
import NotFound from "@/app/not-found"
import { parseCatalogUrl } from "@/lib/catalog/filter-url"
import { discoveryPage, productCard } from "@/test/catalog-fixtures"
import { CatalogListing } from "./catalog-listing"
import { SearchForm } from "./search-form"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const base = {
  title: "فروشگاه",
  breadcrumbs: [{ href: "/", label: "خانه" }, { label: "فروشگاه" }],
  basePath: "/shop",
  mode: "listing" as const,
  parent: { href: "/shop", label: "همه محصولات" },
}

describe("CatalogListing", () => {
  it("puts nothing but the head before the products and later text after them", () => {
    render(
      <CatalogListing
        {...base}
        state={parseCatalogUrl({}, "listing")}
        page={discoveryPage({ total: 30, pageCount: 2, products: [productCard()] })}
        belowResults={<p>توضیح زیر نتایج</p>}
      />,
    )
    const heading = screen.getByRole("heading", { level: 1, name: "فروشگاه" })
    const results = screen.getByRole("list", { name: "محصولات" })
    const below = screen.getByText("توضیح زیر نتایج")
    expect(heading.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(results.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole("navigation", { name: "صفحه‌بندی" })).toBeInTheDocument()
  })

  it("offers the filter column and the phone filter sheet trigger", () => {
    render(<CatalogListing {...base} state={parseCatalogUrl({}, "listing")} page={discoveryPage()} />)
    expect(screen.getByRole("complementary", { name: "فیلترها" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "فیلترها" })).toHaveAttribute("aria-haspopup", "dialog")
  })

  it("shows the empty state with a way back when nothing matches", () => {
    render(
      <CatalogListing
        {...base}
        basePath="/shop/sale"
        showFilters={false}
        emptyMessage="در حال حاضر محصول حراجی نداریم."
        state={parseCatalogUrl({}, "listing")}
        page={discoveryPage({ products: [], total: 0, pageCount: 0 })}
      />,
    )
    expect(screen.getByRole("status")).toHaveTextContent("در حال حاضر محصول حراجی نداریم.")
    expect(screen.queryByRole("complementary", { name: "فیلترها" })).not.toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "محصولات" })).not.toBeInTheDocument()
    expect(screen.queryByRole("group", { name: "نحوه نمایش" })).not.toBeInTheDocument()
  })

  it("keeps the query line on an empty filtered listing so its chips can undo the filter", () => {
    render(
      <CatalogListing
        {...base}
        state={parseCatalogUrl({ brand: "cinere" }, "listing")}
        page={discoveryPage({ products: [], total: 0, pageCount: 0 })}
      />,
    )
    expect(screen.getByRole("link", { name: "حذف فیلتر برند: Cinere" })).toBeInTheDocument()
  })

  it("renders a one-line note under the title and suggestions above the results", () => {
    render(
      <CatalogListing
        {...base}
        note={<p>یادداشت کوتاه</p>}
        aboveResults={<p>پیشنهادها</p>}
        state={parseCatalogUrl({}, "listing")}
        page={discoveryPage()}
      />,
    )
    const results = screen.getByRole("list", { name: "محصولات" })
    expect(screen.getByText("پیشنهادها").compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText("یادداشت کوتاه")).toBeInTheDocument()
  })
})

describe("ErrorPage", () => {
  it("explains calmly, never shows internals, and retries", () => {
    const reset = vi.fn()
    render(<ErrorPage error={Object.assign(new Error("relation catalog_x does not exist"), { digest: "123" })} reset={reset} />)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("مشکلی پیش آمد")
    expect(document.body).not.toHaveTextContent(/relation|catalog_x|123/u)
    fireEvent.click(screen.getByRole("button", { name: "تلاش دوباره" }))
    expect(reset).toHaveBeenCalledOnce()
    expect(screen.getByRole("link", { name: "صفحه اصلی" })).toHaveAttribute("href", "/")
  })
})

describe("NotFound", () => {
  it("names the problem in Persian and offers search, home, and the shop", () => {
    render(<NotFound />)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("این صفحه پیدا نشد")
    expect(screen.getByRole("search")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "صفحه اصلی" })).toHaveAttribute("href", "/")
    expect(screen.getByRole("link", { name: "فروشگاه" })).toHaveAttribute("href", "/shop")
  })
})

describe("SearchForm", () => {
  it("submits q to the search page and names what it searches", () => {
    render(<SearchForm id="test-search" defaultValue="کرم" />)
    const form = screen.getByRole("search")
    expect(form).toHaveAttribute("action", "/search")
    expect(form).toHaveAttribute("method", "get")
    const input = within(form).getByRole("combobox", { name: "جست‌وجو در فروشگاه" })
    expect(input).toHaveAttribute("name", "q")
    expect(input).toHaveAttribute("placeholder", "جست‌وجوی محصول، برند یا دسته")
    expect(input).toHaveValue("کرم")
    expect(input).toHaveAttribute("maxlength", "120")
  })
})
