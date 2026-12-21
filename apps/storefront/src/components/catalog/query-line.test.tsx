import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { parseCatalogUrl } from "@/lib/catalog/filter-url"
import { Breadcrumb } from "./breadcrumb"
import { EmptyResults } from "./empty-results"
import { Pagination } from "./pagination"
import { QueryLine } from "./query-line"

const names = {
  category: new Map([["skin-care", "مراقبت پوست"]]),
  brand: new Map([["cinere", "Cinere"]]),
  concern: new Map([["dryness", "خشکی"]]),
}

describe("QueryLine", () => {
  const state = parseCatalogUrl(
    { brand: "cinere", concern: "dryness", min_price: "100000", sort: "price_asc" },
    "listing",
  )

  it("states the count and every active filter as a removable chip", () => {
    render(<QueryLine basePath="/shop" mode="listing" state={state} total={12} names={names} />)
    expect(screen.getByText("۱۲ محصول")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "حذف فیلتر برند: Cinere" })).toHaveAttribute(
      "href",
      "/shop?concern=dryness&min_price=100000&sort=price_asc",
    )
    expect(screen.getByRole("link", { name: "حذف فیلتر کاربرد: خشکی" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "حذف فیلتر حداقل قیمت: ۱۰۰٬۰۰۰ تومان" })).toBeInTheDocument()
  })

  it("states the only-available switch as its own removable chip", () => {
    render(
      <QueryLine
        basePath="/shop"
        mode="listing"
        state={parseCatalogUrl({ availability: "available", brand: "cinere" }, "listing")}
        total={4}
        names={names}
      />,
    )
    expect(screen.getByRole("link", { name: "حذف فیلتر فقط کالاهای موجود" })).toHaveAttribute("href", "/shop?brand=cinere")
    expect(screen.getByRole("link", { name: "پاک کردن همه فیلترها" })).toHaveAttribute("href", "/shop")
  })

  it("offers clear all only once two or more filters are active, keeping sort and view", () => {
    const { rerender } = render(<QueryLine basePath="/shop" mode="listing" state={state} total={3} names={names} />)
    expect(screen.getByRole("link", { name: "پاک کردن همه فیلترها" })).toHaveAttribute("href", "/shop?sort=price_asc")

    rerender(
      <QueryLine basePath="/shop" mode="listing" state={parseCatalogUrl({ brand: "cinere" }, "listing")} total={3} names={names} />,
    )
    expect(screen.queryByRole("link", { name: "پاک کردن همه فیلترها" })).not.toBeInTheDocument()
  })

  it("switches between list and grid through canonical links", () => {
    render(<QueryLine basePath="/shop" mode="listing" state={state} total={3} names={names} />)
    const view = screen.getByRole("group", { name: "نحوه نمایش" })
    expect(within(view).getByRole("link", { name: "فهرست" })).toHaveAttribute("aria-current", "true")
    expect(within(view).getByRole("link", { name: "شبکه" })).toHaveAttribute(
      "href",
      "/shop?brand=cinere&concern=dryness&min_price=100000&sort=price_asc&view=grid",
    )
  })

  it("names the current sort and offers only data-backed orders", () => {
    render(<QueryLine basePath="/shop" mode="listing" state={state} total={3} names={names} />)
    expect(screen.getByText("مرتب‌سازی: قیمت، کم به زیاد")).toBeInTheDocument()
    const menu = screen.getByRole("list", { name: "ترتیب نتایج" })
    expect(within(menu).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "جدیدترین",
      "قیمت، کم به زیاد",
      "قیمت، زیاد به کم",
    ])
    expect(within(menu).getByRole("link", { name: "قیمت، کم به زیاد" })).toHaveAttribute("aria-current", "true")
    expect(screen.queryByText(/پرفروش|محبوب/u)).not.toBeInTheDocument()
  })

  it("adds relevance to the sort menu on search and can hide sort entirely", () => {
    const search = parseCatalogUrl({ q: "کرم" }, "search")
    const { rerender } = render(<QueryLine basePath="/search" mode="search" state={search} total={1} names={names} />)
    expect(within(screen.getByRole("list", { name: "ترتیب نتایج" })).getAllByRole("link")[0]).toHaveTextContent("مرتبط‌ترین")

    rerender(<QueryLine basePath="/search" mode="search" state={search} total={1} names={names} showSort={false} />)
    expect(screen.queryByRole("list", { name: "ترتیب نتایج" })).not.toBeInTheDocument()
  })
})

describe("Pagination", () => {
  it("renders real page links with the current page marked and a page-of-total line", () => {
    const state = parseCatalogUrl({ page: "2", brand: "cinere" }, "listing")
    render(<Pagination basePath="/shop" mode="listing" state={state} pageCount={3} />)
    const nav = screen.getByRole("navigation", { name: "صفحه‌بندی" })
    expect(nav).toHaveTextContent("صفحه ۲ از ۳")
    expect(within(nav).getByRole("link", { name: "صفحه ۲" })).toHaveAttribute("aria-current", "page")
    expect(within(nav).getByRole("link", { name: "صفحه ۱" })).toHaveAttribute("href", "/shop?brand=cinere")
    expect(within(nav).getByRole("link", { name: "صفحه ۳" })).toHaveAttribute("href", "/shop?brand=cinere&page=3")
    expect(within(nav).getByRole("link", { name: "صفحه بعد" })).toHaveAttribute("href", "/shop?brand=cinere&page=3")
    expect(within(nav).getByRole("link", { name: "صفحه قبل" })).toHaveAttribute("href", "/shop?brand=cinere")
  })

  it("collapses long ranges around the current page", () => {
    const state = parseCatalogUrl({ page: "10" }, "listing")
    render(<Pagination basePath="/shop" mode="listing" state={state} pageCount={20} />)
    const labels = within(screen.getByRole("list", { name: "شماره صفحه‌ها" }))
      .getAllByRole("listitem", { hidden: true })
      .map((item) => item.textContent)
    expect(labels).toEqual(["۱", "…", "۹", "۱۰", "۱۱", "…", "۲۰"])
    expect(screen.getAllByText("…")[0]).toHaveAttribute("aria-hidden", "true")
  })

  it("renders nothing for a single page", () => {
    const { container } = render(
      <Pagination basePath="/shop" mode="listing" state={parseCatalogUrl({}, "listing")} pageCount={1} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe("EmptyResults", () => {
  it("names the active filters and gives one clear-all action plus the parent listing", () => {
    const state = parseCatalogUrl({ brand: "cinere", max_price: "5000" }, "listing")
    render(
      <EmptyResults basePath="/categories/skin-care" mode="listing" state={state} names={names} parent={{ href: "/shop", label: "همه محصولات" }} />,
    )
    const status = screen.getByRole("status")
    expect(status).toHaveTextContent("با این فیلترها محصولی پیدا نشد")
    expect(status).toHaveTextContent("برند: Cinere")
    expect(status).toHaveTextContent("حداکثر قیمت: ۵٬۰۰۰ تومان")
    expect(screen.getByRole("link", { name: "پاک کردن همه فیلترها" })).toHaveAttribute("href", "/categories/skin-care")
    expect(screen.getByRole("link", { name: "همه محصولات" })).toHaveAttribute("href", "/shop")
  })

  it("states a plain message without inventing merchandising when nothing is filtered", () => {
    render(
      <EmptyResults
        basePath="/shop/sale"
        mode="listing"
        state={parseCatalogUrl({}, "listing")}
        names={names}
        message="در حال حاضر محصول حراجی نداریم."
        parent={{ href: "/shop", label: "همه محصولات" }}
      />,
    )
    expect(screen.getByRole("status")).toHaveTextContent("در حال حاضر محصول حراجی نداریم.")
    expect(screen.queryByRole("link", { name: "پاک کردن همه فیلترها" })).not.toBeInTheDocument()
  })
})

describe("Breadcrumb", () => {
  it("links every ancestor and marks the current page without a link", () => {
    render(<Breadcrumb items={[{ href: "/", label: "خانه" }, { href: "/shop", label: "فروشگاه" }, { label: "مراقبت پوست" }]} />)
    const nav = screen.getByRole("navigation", { name: "مسیر صفحه" })
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["خانه", "فروشگاه"])
    expect(within(nav).getByText("مراقبت پوست")).toHaveAttribute("aria-current", "page")
  })
})
