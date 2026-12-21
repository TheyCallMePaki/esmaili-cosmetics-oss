import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { productCard } from "@/test/catalog-fixtures"
import { ProductCard } from "./product-card"
import { ProductResults } from "./product-grid"
import { ResultRow } from "./result-row"

const withPrice = (sellingPriceToman: number, compareAtPriceToman: number | null) =>
  productCard({
    selectedVariant: {
      ...productCard().selectedVariant,
      price: { currency: "TOMAN", sellingPriceToman, compareAtPriceToman },
    },
  })

describe("ProductCard", () => {
  it("is one link to the product named by its Persian title", () => {
    render(<ProductCard card={productCard()} />)
    const links = screen.getAllByRole("link")
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName("کرم آبرسان سینره")
    expect(links[0]).toHaveAttribute("href", "/products/cinere-hydrating-cream")
  })

  it("shows Latin brand, size, Toman price, and stock in words", () => {
    render(<ProductCard card={productCard()} />)
    const card = screen.getByRole("article")
    // An isolated inline run keeps Latin brands on the reading-start side of an RTL block.
    const brand = within(card).getByText("Cinere")
    expect(brand.tagName).toBe("BDI")
    expect(brand.parentElement).not.toHaveAttribute("dir")
    expect(card).toHaveTextContent("۵۰ میلی‌لیتر")
    expect(card).toHaveTextContent("۴۸۰٬۰۰۰ تومان")
    expect(card).toHaveTextContent("موجود")
  })

  it("reserves the image box with approved AVIF before WebP and no layout shift", () => {
    const { container } = render(<ProductCard card={productCard()} />)
    const sources = [...container.querySelectorAll("picture source")]
    expect(sources.map((source) => source.getAttribute("type"))).toEqual(["image/avif", "image/webp"])
    expect(sources[0]).toHaveAttribute(
      "srcset",
      "http://backend.test:9000/catalog-media/prod_a/320.avif 320w, http://backend.test:9000/catalog-media/prod_a/640.avif 640w",
    )
    const image = container.querySelector("img")
    expect(image).toHaveAttribute("width", "960")
    expect(image).toHaveAttribute("height", "960")
    expect(image).toHaveAttribute("alt", "")
  })

  it("speaks a legitimate prior price and hides an illegitimate one", () => {
    const { rerender } = render(<ProductCard card={withPrice(400_000, 500_000)} />)
    expect(screen.getByRole("article")).toHaveTextContent("قیمت قبلی: ۵۰۰٬۰۰۰ تومان")

    rerender(<ProductCard card={withPrice(400_000, 400_000)} />)
    expect(screen.getByRole("article")).not.toHaveTextContent("قیمت قبلی")
  })

  it("offers no quick add or other button in Phase 2", () => {
    render(<ProductCard card={productCard()} />)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("marks an unavailable product in words", () => {
    const soldOut = productCard({ selectedVariant: { ...productCard().selectedVariant, availability: "out_of_stock" } })
    render(<ProductCard card={soldOut} />)
    expect(screen.getByRole("article")).toHaveAttribute("data-availability", "out_of_stock")
    expect(screen.getByRole("article")).toHaveTextContent("ناموجود")
  })
})

describe("ResultRow", () => {
  it("is one link and states product, purpose, stock, and price", () => {
    render(<ResultRow card={productCard()} />)
    expect(screen.getAllByRole("link")).toHaveLength(1)
    const row = screen.getByRole("article")
    expect(row).toHaveTextContent("کاربرد: خشکی")
    expect(row).toHaveTextContent("موجود")
    expect(row).toHaveTextContent("۴۸۰٬۰۰۰ تومان")
  })

  it("isolates the Latin brand inside the RTL row", () => {
    render(<ResultRow card={productCard()} />)
    expect(within(screen.getByRole("article")).getByText("Cinere").tagName).toBe("BDI")
  })

  it("omits the purpose cell when the product has no reviewed concern", () => {
    render(<ResultRow card={productCard({ concerns: [] })} />)
    expect(screen.getByRole("article")).not.toHaveTextContent("کاربرد")
  })
})

describe("ProductResults", () => {
  const cards = [productCard(), productCard({ id: "prod_b", handle: "other", title: "سرم" })]

  it("renders the default list view as rows", () => {
    render(<ProductResults products={cards} view="list" />)
    const list = screen.getByRole("list", { name: "محصولات" })
    expect(list).toHaveAttribute("data-view", "list")
    expect(within(list).getAllByRole("listitem")).toHaveLength(2)
  })

  it("renders the grid view as cards", () => {
    render(<ProductResults products={cards} view="grid" />)
    expect(screen.getByRole("list", { name: "محصولات" })).toHaveAttribute("data-view", "grid")
  })
})
