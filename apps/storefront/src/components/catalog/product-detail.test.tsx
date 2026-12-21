import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { productCard, productDetail } from "@/test/catalog-fixtures"
import { BuyBox } from "./buy-box"
import { ProductFacts } from "./product-facts"
import { ProductGallery, TextureScaleStrip } from "./product-gallery"
import { RelatedProducts } from "./related-products"
import { ReviewList } from "./review-list"
import { VariantPicker } from "./variant-picker"

const replace = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }))

beforeEach(() => replace.mockReset())

const product = productDetail()

describe("ProductGallery", () => {
  it("shows the primary image first with its dimensions and a useful alt", () => {
    render(<ProductGallery images={product.gallery} title={product.title} />)
    const stage = screen.getByRole("group", { name: "تصاویر محصول" })
    const main = within(stage).getAllByRole("img")[0]!
    expect(main).toHaveAttribute("alt", "کرم آبرسان سینره")
    expect(main).toHaveAttribute("width", "960")
    expect(main).toHaveAttribute("height", "960")
  })

  it("names an image whose alt is missing after the product and its position", () => {
    render(<ProductGallery images={product.gallery} title={product.title} />)
    expect(screen.getByRole("img", { name: "کرم آبرسان سینره، تصویر ۳" })).toBeInTheDocument()
  })

  it("offers one native radio per image, so arrow keys move between thumbnails", () => {
    render(<ProductGallery images={product.gallery} title={product.title} />)
    const choices = screen.getAllByRole("radio")
    expect(choices.map((choice) => choice.getAttribute("aria-label"))).toEqual([
      "تصویر ۱ از ۳",
      "تصویر ۲ از ۳",
      "تصویر ۳ از ۳",
    ])
    expect(choices[0]).toBeChecked()
    expect(new Set(choices.map((choice) => choice.getAttribute("name"))).size).toBe(1)
    fireEvent.click(choices[1]!)
    expect(choices[1]).toBeChecked()
  })

  it("drops the thumbnail row for a single image", () => {
    render(<ProductGallery images={[product.primaryImage]} title={product.title} />)
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
    expect(screen.getByRole("img", { name: "کرم آبرسان سینره" })).toBeInTheDocument()
  })
})

describe("TextureScaleStrip", () => {
  it("labels each approved texture and scale image by what it shows", () => {
    render(<TextureScaleStrip items={product.textureScale} title={product.title} />)
    const strip = screen.getByRole("region", { name: "بافت و اندازه" })
    expect(within(strip).getAllByRole("figure").map((figure) => figure.querySelector("figcaption")?.textContent)).toEqual([
      "بافت",
      "اندازه",
    ])
    expect(within(strip).getByRole("img", { name: "بافت کرم روی پوست" })).toBeInTheDocument()
  })

  it("renders nothing without approved texture or scale images", () => {
    const { container } = render(<TextureScaleStrip items={[]} title={product.title} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("VariantPicker", () => {
  it("labels the group by what varies and names the selected value", () => {
    render(<VariantPicker product={product} selected={product.variants[0]!} />)
    const group = screen.getByRole("radiogroup", { name: "حجم: ۵۰ میلی‌لیتر" })
    expect(within(group).getByRole("radio", { name: "۵۰ میلی‌لیتر" })).toBeChecked()
  })

  it("keeps a sold-out variant listed but disabled and says so in words", () => {
    render(<VariantPicker product={product} selected={product.variants[0]!} />)
    const soldOut = screen.getByRole("radio", { name: "۲۰۰ میلی‌لیتر (ناموجود)" })
    expect(soldOut).toBeDisabled()
  })

  it("moves to the variant's canonical URL so the server supplies price and stock", () => {
    render(<VariantPicker product={product} selected={product.variants[0]!} />)
    fireEvent.click(screen.getByRole("radio", { name: "۱۰۰ میلی‌لیتر" }))
    expect(replace).toHaveBeenCalledWith("/products/cinere-hydrating-cream?variant=variant_b", { scroll: false })
  })

  it("is a plain GET form, so it also works without JavaScript", () => {
    const { container } = render(<VariantPicker product={product} selected={product.variants[0]!} />)
    const form = container.querySelector("form")!
    expect(form).toHaveAttribute("method", "get")
    expect(form).toHaveAttribute("action", "/products/cinere-hydrating-cream")
    expect(screen.getAllByRole("radio").every((radio) => radio.getAttribute("name") === "variant")).toBe(true)
  })

  it("does not appear for a single-variant product", () => {
    const single = productDetail({ variants: [productCard().selectedVariant] })
    const { container } = render(<VariantPicker product={single} selected={single.variants[0]!} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("BuyBox", () => {
  it("follows the M10 order: brand, name, size, server price, stock in words", () => {
    render(<BuyBox product={product} selected={product.variants[1]!} />)
    const box = screen.getByRole("region", { name: "کرم آبرسان سینره" })
    const text = box.textContent ?? ""
    const order = ["Cinere", "کرم آبرسان سینره", "۱۰۰ میلی‌لیتر", "۸۲۰٬۰۰۰ تومان", "موجودی محدود"].map((part) => text.indexOf(part))
    expect(order.every((position) => position >= 0)).toBe(true)
    expect([...order].sort((left, right) => left - right)).toEqual(order)
    expect(within(box).getByRole("heading", { level: 1, name: "کرم آبرسان سینره" })).toBeInTheDocument()
    expect(within(box).getByRole("link", { name: "Cinere" })).toHaveAttribute("href", "/brands/cinere")
  })

  it("shows add to cart as unavailable with its reason, never a working cart", () => {
    render(<BuyBox product={product} selected={product.variants[0]!} />)
    const button = screen.getByRole("button", { name: "افزودن به سبد" })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription("سفارش آنلاین هنوز فعال نشده است. این محصول را می‌توانید حضوری از فروشگاه بخرید.")
    expect(screen.getByRole("link", { name: "خرید حضوری" })).toHaveAttribute("href", "/contact")
  })

  it("says a sold-out variant is unavailable in words", () => {
    render(<BuyBox product={product} selected={product.variants[2]!} />)
    expect(screen.getByRole("button", { name: "افزودن به سبد" })).toHaveAccessibleDescription("این حجم فعلاً ناموجود است.")
  })

  it("lists only the fulfillment the store actually offers", () => {
    render(<BuyBox product={product} selected={product.variants[0]!} />)
    const lines = screen.getByRole("list", { name: "روش‌های دریافت" })
    expect(within(lines).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "تحویل حضوری از فروشگاه در بازار ۱۵ خرداد",
      "ارسال در تهران",
    ])
  })
})

describe("ProductFacts", () => {
  it("renders reviewed facts as a label/value datasheet with their review state", () => {
    render(<ProductFacts facts={product.facts} />)
    const section = screen.getByRole("region", { name: "مشخصات" })
    expect(within(section).getAllByRole("term").map((term) => term.textContent)).toEqual(["نوع پوست", "کشور سازنده"])
    expect(within(section).getAllByRole("definition").map((value) => value.textContent)).toEqual(["خشک و معمولی", "فرانسه"])
    expect(section).toHaveTextContent("بررسی‌شده توسط فروشگاه")
  })

  it("keeps unreviewed facts absent and hides the section when none remain", () => {
    const { container } = render(<ProductFacts facts={[{ label: "ادعا", value: "بدون منبع", reviewState: "source_recorded" }]} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("ReviewList", () => {
  it("shows each approved review with its Persian date and purchase state in words", () => {
    render(<ReviewList reviews={product.reviews} />)
    const [first, second] = screen.getAllByRole("article")
    expect(first).toHaveTextContent("مریم")
    expect(first).toHaveTextContent("خرید تأییدشده")
    expect(within(first!).getAllByRole("time")[0]).toHaveAttribute("datetime", "2026-09-26T08:00:00.000Z")
    expect(within(first!).getAllByRole("time")[0]).toHaveTextContent("۴ مهر ۱۴۰۵")
    expect(second).toHaveTextContent("خرید تأییدنشده")
  })

  it("indents one official reply labelled as the store's", () => {
    render(<ReviewList reviews={product.reviews} />)
    const reply = screen.getByRole("group", { name: "پاسخ فروشگاه" })
    expect(reply).toHaveTextContent("ممنون از نظر شما.")
    expect(screen.getAllByRole("group", { name: "پاسخ فروشگاه" })).toHaveLength(1)
  })

  it("has no star average, review count, or submission form", () => {
    render(<ReviewList reviews={product.reviews} />)
    const section = screen.getByRole("region", { name: "نظرها" })
    expect(section).not.toHaveTextContent(/ستاره|امتیاز|[۰-۹]+ نظر/u)
    expect(section.querySelector("form, textarea")).toBeNull()
  })

  it("states plainly when there is no review yet", () => {
    render(<ReviewList reviews={[]} />)
    expect(screen.getByRole("region", { name: "نظرها" })).toHaveTextContent("هنوز نظری برای این محصول ثبت نشده است.")
  })
})

describe("RelatedProducts", () => {
  it("keeps the backend order and labels each slot by why it is there", () => {
    render(<RelatedProducts related={product.related} />)
    const section = screen.getByRole("region", { name: "محصولات مرتبط" })
    const slots = within(section).getAllByRole("listitem")
    expect(slots.map((slot) => slot.querySelector("[data-why]")?.textContent)).toEqual([
      "برای همین نیاز",
      "برای همین نیاز",
      "از همین برند",
    ])
    expect(slots.map((slot) => within(slot).getByRole("heading", { level: 3 }).textContent)).toEqual([
      "بالم ترمیم‌کننده",
      "سرم آبرسان",
      "ژل شست‌وشوی سینره",
    ])
  })

  it("hides a missing slot instead of filling it", () => {
    render(<RelatedProducts related={{ samePurpose: [productCard({ id: "prod_b", handle: "b" })], sameBrand: null }} />)
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
  })

  it("renders nothing when the backend found no related product", () => {
    const { container } = render(<RelatedProducts related={{ samePurpose: [], sameBrand: null }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
