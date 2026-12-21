import type { CatalogFacetsDto } from "@esmaili/catalog-domain"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { parseCatalogUrl } from "@/lib/catalog/filter-url"
import { FilterSheet } from "./filter-sheet"
import { FilterForm } from "./filters"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")) }
})

beforeEach(() => push.mockReset())

const facets: CatalogFacetsDto = {
  categories: [
    { handle: "cleansers", name: "پاک‌کننده", count: 2 },
    { handle: "skin-care", name: "مراقبت پوست", count: 5 },
  ],
  brands: [{ handle: "cinere", name: "Cinere", count: 3 }],
  concerns: [{ handle: "dryness", name: "خشکی", count: 4 }],
  attributes: {},
}

const listing = (raw = {}) => parseCatalogUrl(raw, "listing")

describe("FilterForm", () => {
  it("renders the fixed group order with one fieldset and legend each", () => {
    render(<FilterForm id="column" basePath="/shop" mode="listing" state={listing()} facets={facets} />)
    expect(screen.getAllByRole("group").map((group) => group.querySelector("legend")?.textContent)).toEqual([
      "دسته‌بندی",
      "برند",
      "کاربرد",
      "قیمت (تومان)",
      "موجودی",
    ])
  })

  it("checks selected values and keeps a selected value the facets no longer report", () => {
    render(
      <FilterForm id="column" basePath="/shop" mode="listing" state={listing({ brand: ["cinere", "gone-brand"] })} facets={facets} />,
    )
    const brand = screen.getByRole("group", { name: "برند" })
    expect(within(brand).getByRole("checkbox", { name: /Cinere/u })).toBeChecked()
    expect(within(brand).getByRole("checkbox", { name: /gone-brand/u })).toBeChecked()
    expect(within(brand).getByRole("checkbox", { name: "Cinere (۳)" })).toBeInTheDocument()
  })

  it("hides the group a taxonomy page locks", () => {
    render(<FilterForm id="column" basePath="/brands/cinere" mode="listing" state={listing()} facets={facets} locked="brand" />)
    expect(screen.queryByRole("group", { name: "برند" })).not.toBeInTheDocument()
  })

  it("turns the category group into links to the other categories on a category page", () => {
    render(
      <FilterForm id="column" basePath="/categories/skin-care" mode="listing" state={listing()} facets={facets} locked="category" currentCategory="skin-care" />,
    )
    const group = screen.getByRole("navigation", { name: "دسته‌بندی" })
    expect(within(group).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/categories/cleansers"])
    expect(within(group).getByRole("link")).toHaveTextContent("پاک‌کننده (۲)")
  })

  it("labels the Toman price inputs and keeps them left-to-right numeric", () => {
    render(<FilterForm id="column" basePath="/shop" mode="listing" state={listing({ min_price: "100" })} facets={facets} />)
    const minimum = screen.getByLabelText("از")
    expect(minimum).toHaveAttribute("dir", "ltr")
    expect(minimum).toHaveAttribute("inputmode", "numeric")
    expect(minimum).toHaveValue("100")
    expect(screen.getByLabelText("تا")).toHaveValue("")
    expect(screen.getByRole("button", { name: "اعمال قیمت" })).toHaveAttribute("type", "submit")
  })

  it("navigates to the canonical URL on submit, resetting the page", () => {
    render(<FilterForm id="column" basePath="/shop" mode="listing" state={listing({ sort: "price_desc", page: "3" })} facets={facets} />)
    fireEvent.click(screen.getByRole("checkbox", { name: /Cinere/u }))
    fireEvent.change(screen.getByLabelText("از"), { target: { value: "۱۰۰" } })
    fireEvent.click(screen.getByRole("button", { name: "اعمال قیمت" }))
    expect(push).toHaveBeenLastCalledWith("/shop?brand=cinere&min_price=100&sort=price_desc", { scroll: false })
  })

  it("applies a checkbox immediately when auto-submit is on", () => {
    render(<FilterForm id="column" basePath="/shop" mode="listing" state={listing()} facets={facets} autoSubmit />)
    fireEvent.click(screen.getByRole("checkbox", { name: /خشکی/u }))
    expect(push).toHaveBeenCalledWith("/shop?concern=dryness", { scroll: false })
  })

  it("keeps the query, sort, and view of a search while filtering", () => {
    const state = parseCatalogUrl({ q: "کرم", sort: "price_asc", view: "grid" }, "search")
    render(<FilterForm id="column" basePath="/search" mode="search" state={state} facets={facets} autoSubmit />)
    fireEvent.click(screen.getByRole("checkbox", { name: /Cinere/u }))
    expect(push).toHaveBeenCalledWith("/search?q=%DA%A9%D8%B1%D9%85&brand=cinere&sort=price_asc&view=grid", { scroll: false })
  })

  it("offers the only-available switch last and applies it immediately", () => {
    const { rerender } = render(
      <FilterForm id="column" basePath="/shop" mode="listing" state={listing({ brand: "cinere" })} facets={facets} autoSubmit />,
    )
    const toggle = screen.getByRole("switch", { name: "فقط کالاهای موجود" })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(push).toHaveBeenLastCalledWith("/shop?brand=cinere&availability=available", { scroll: false })

    rerender(
      <FilterForm id="column" basePath="/shop" mode="listing" state={listing({ availability: "available" })} facets={facets} autoSubmit />,
    )
    expect(screen.getByRole("switch", { name: "فقط کالاهای موجود" })).toBeChecked()
  })

  it("offers a brand search box only for long brand lists", () => {
    const many: CatalogFacetsDto = {
      ...facets,
      brands: Array.from({ length: 9 }, (_, index) => ({ handle: `brand-${index}`, name: `Brand ${index}`, count: 1 })),
    }
    render(<FilterForm id="column" basePath="/shop" mode="listing" state={listing()} facets={many} />)
    const search = screen.getByRole("searchbox", { name: "جست‌وجوی برند" })
    fireEvent.change(search, { target: { value: "brand 3" } })
    const brand = screen.getByRole("group", { name: "برند" })
    expect(within(brand).getAllByRole("checkbox").map((box) => box.getAttribute("value"))).toEqual(["brand-3"])
  })
})

describe("FilterSheet", () => {
  it("opens a labelled sheet from a trigger that shows the active count", () => {
    render(<FilterSheet basePath="/shop" mode="listing" state={listing({ brand: "cinere", concern: "dryness" })} facets={facets} />)
    fireEvent.click(screen.getByRole("button", { name: "فیلترها (۲)" }))
    const sheet = screen.getByRole("dialog", { name: "فیلترها" })
    expect(sheet).toHaveAttribute("open")
    expect(within(sheet).getByRole("button", { name: "نمایش نتایج" })).toBeInTheDocument()
    expect(within(sheet).getByRole("link", { name: "پاک کردن همه" })).toHaveAttribute("href", "/shop")
  })

  it("closes after applying and from its visible close button", () => {
    render(<FilterSheet basePath="/shop" mode="listing" state={listing()} facets={facets} />)
    fireEvent.click(screen.getByRole("button", { name: "فیلترها" }))
    const sheet = screen.getByRole("dialog", { name: "فیلترها" })
    fireEvent.click(within(sheet).getByRole("checkbox", { name: /Cinere/u }))
    expect(push).not.toHaveBeenCalled()
    fireEvent.click(within(sheet).getByRole("button", { name: "نمایش نتایج" }))
    expect(push).toHaveBeenCalledWith("/shop?brand=cinere", { scroll: false })
    expect(sheet).not.toHaveAttribute("open")

    fireEvent.click(screen.getByRole("button", { name: "فیلترها" }))
    fireEvent.click(within(sheet).getByRole("button", { name: "بستن فیلترها" }))
    expect(sheet).not.toHaveAttribute("open")
  })
})
