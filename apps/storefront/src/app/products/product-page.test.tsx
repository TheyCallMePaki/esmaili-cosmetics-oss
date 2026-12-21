import { render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { productDetail } from "@/test/catalog-fixtures"
import ProductNotFound from "./[handle]/not-found"
import ProductPage, { generateMetadata } from "./[handle]/page"

const loadProduct = vi.fn()
const loadProductDetail = vi.fn()

vi.mock("@/lib/catalog/queries", () => ({
  loadProduct: (...args: unknown[]) => loadProduct(...args),
  loadProductDetail: (...args: unknown[]) => loadProductDetail(...args),
}))

class NotFoundSignal extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundSignal("not found")
  },
  useRouter: () => ({ replace: vi.fn() }),
}))

const product = productDetail()
const props = (handle: string, search: Record<string, string> = {}) => ({
  params: Promise.resolve({ handle }),
  searchParams: Promise.resolve(search),
})

beforeEach(() => {
  loadProduct.mockReset()
  loadProductDetail.mockReset()
  loadProduct.mockResolvedValue({ product, selected: product.variants[1] })
  loadProductDetail.mockResolvedValue(product)
})

describe("product page", () => {
  it("loads the product with its URL parameters and renders the selected variant", async () => {
    render(await ProductPage(props("cinere-hydrating-cream", { variant: "variant_b" })))
    expect(loadProduct).toHaveBeenCalledWith("cinere-hydrating-cream", { variant: "variant_b" })
    expect(screen.getByRole("heading", { level: 1, name: "کرم آبرسان سینره" })).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "کرم آبرسان سینره" })).toHaveTextContent("۸۲۰٬۰۰۰ تومان")
  })

  it("places the breadcrumb first, ending at the product without a link", async () => {
    render(await ProductPage(props("cinere-hydrating-cream")))
    const trail = screen.getByRole("navigation", { name: "مسیر صفحه" })
    expect(within(trail).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/shop", "/brands/cinere"])
    expect(within(trail).getByText("کرم آبرسان سینره")).toHaveAttribute("aria-current", "page")
  })

  it("renders gallery, texture strip, facts, reviews, and related slots in page order", async () => {
    render(await ProductPage(props("cinere-hydrating-cream")))
    const names = ["تصاویر محصول", "بافت و اندازه", "مشخصات", "نظرها", "محصولات مرتبط"]
    const nodes = names.map((name) => screen.getByRole(name === "تصاویر محصول" ? "group" : "region", { name }))
    for (let index = 1; index < nodes.length; index += 1) {
      expect(nodes[index - 1]!.compareDocumentPosition(nodes[index]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it("never calls the backend for a malformed handle", async () => {
    await expect(ProductPage(props("Bad Handle!"))).rejects.toBeInstanceOf(NotFoundSignal)
    expect(loadProduct).not.toHaveBeenCalled()
  })

  it("titles the page by product and points search engines at the plain URL", async () => {
    const metadata = await generateMetadata(props("cinere-hydrating-cream", { variant: "variant_b" }))
    expect(metadata.title).toBe("کرم آبرسان سینره")
    expect(metadata.alternates).toEqual({ canonical: "/products/cinere-hydrating-cream" })
    expect(String(metadata.description)).toContain("Cinere")
  })
})

describe("product not found", () => {
  it("says in plain Persian that the product is gone and offers search, home, and shop", () => {
    render(<ProductNotFound />)
    expect(screen.getByRole("heading", { level: 1, name: "این محصول پیدا نشد" })).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "جست‌وجو در فروشگاه" })).toBeInTheDocument()
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/", "/shop"])
  })
})
