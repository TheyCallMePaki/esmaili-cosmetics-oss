/** @jest-environment jsdom */
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MediaUpload } from "../media-upload"
import {
  deferred,
  type FakeResponse,
  installFetch,
  renderScreen,
  respond,
} from "./harness"

const products = respond(200, {
  products: [
    { id: "prod_1", title: "کرم آبرسان" },
    { id: "prod_2", title: "کرم ضدآفتاب" },
  ],
})

const photo = () => new File([new Uint8Array([255, 216, 255])], "front.jpg", { type: "image/jpeg" })

const fillValidForm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByRole("searchbox", { name: "جستجوی محصول" }), "کرم")
  await user.click(screen.getByRole("button", { name: "جستجو" }))
  await user.click(await screen.findByRole("radio", { name: "کرم آبرسان" }))
  await user.upload(screen.getByLabelText("فایل تصویر"), photo())
  await user.type(screen.getByRole("textbox", { name: "متن جایگزین" }), "نمای جلوی بسته")
  await user.click(screen.getByRole("radio", { name: "عکس فروشگاه" }))
  await user.type(screen.getByRole("textbox", { name: "شناسه‌ی عکس در فروشگاه" }), "STORE-17")
  await user.type(
    screen.getByRole("textbox", { name: "مبنای اجازه‌ی استفاده" }),
    "عکاسی در فروشگاه",
  )
  for (const label of ["برند", "نام محصول", "نوع یا اندازه", "نسخه‌ی بسته‌بندی"]) {
    await user.click(screen.getByRole("checkbox", { name: label }))
  }
}

describe("MediaUpload", () => {
  it("records source and permission facts with the image, right to left", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST"
        ? respond(201, { media: { assetId: "media_new" } })
        : products,
    )
    const onCreated = jest.fn()
    const user = userEvent.setup()
    const { container } = renderScreen(<MediaUpload onCreated={onCreated} />)

    expect(container.querySelector("[dir]")?.getAttribute("dir")).toBe("rtl")
    expect(
      container.querySelectorAll('[role="img"]:not([aria-label]):not([aria-labelledby])'),
    ).toHaveLength(0)
    await fillValidForm(user)
    await user.click(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("media_new"))
    expect(fetches.gets()[0].url).toBe(
      `/admin/products?q=${encodeURIComponent("کرم")}&limit=10&fields=id%2Ctitle`,
    )
    const [upload] = fetches.posts()
    expect(upload.url).toBe("/admin/catalog-media")
    const form = upload.body as FormData
    expect((form.get("file") as File).name).toBe("front.jpg")
    expect(JSON.parse(form.get("metadata") as string)).toEqual({
      productId: "prod_1",
      productVariantId: null,
      purpose: "primary",
      altText: "نمای جلوی بسته",
      sortOrder: 0,
      sourceType: "store_owned",
      sourceUrl: null,
      storeOwnedReference: "STORE-17",
      permissionBasis: "عکاسی در فروشگاه",
      packagingMatchChecklist: {
        brand: true,
        productName: true,
        variantOrSize: true,
        packagingVersion: true,
      },
    })
  })

  it("labels the file picker in Persian and names the chosen file", async () => {
    installFetch(() => products)
    const user = userEvent.setup()
    renderScreen(<MediaUpload onCreated={jest.fn()} />)

    expect(screen.getByText("انتخاب فایل")).toBeTruthy()
    expect(screen.getByText("فایلی انتخاب نشده")).toBeTruthy()
    await user.upload(screen.getByLabelText("فایل تصویر"), photo())
    expect(screen.getByText("front.jpg")).toBeTruthy()
  })

  it("marks every missing field and sends nothing", async () => {
    const fetches = installFetch(() => products)
    const user = userEvent.setup()
    renderScreen(<MediaUpload onCreated={jest.fn()} />)

    await user.click(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" }))

    expect((await screen.findByRole("alert")).textContent).toContain("چند مورد نیاز به اصلاح دارد")
    for (const [name, message] of [
      ["متن جایگزین", "متن جایگزین را بنویسید."],
      ["مبنای اجازه‌ی استفاده", "مبنای اجازه را بنویسید."],
      ["نشانی منبع", "نشانی منبع را بنویسید."],
    ]) {
      const field = screen.getByRole("textbox", { name })
      expect(field.getAttribute("aria-invalid")).toBe("true")
      expect(document.getElementById(field.getAttribute("aria-describedby")!)?.textContent).toBe(
        message,
      )
    }
    expect(screen.getByText("محصول را انتخاب کنید.")).toBeTruthy()
    expect(screen.getByText("یک فایل تصویر انتخاب کنید.")).toBeTruthy()
    expect(fetches.posts()).toHaveLength(0)
  })

  it("asks a manufacturer source for a secure address", async () => {
    installFetch(() => products)
    const user = userEvent.setup()
    renderScreen(<MediaUpload onCreated={jest.fn()} />)

    expect(screen.getByRole("radio", { name: "تولیدکننده" }).getAttribute("aria-checked")).toBe(
      "true",
    )
    await user.type(screen.getByRole("textbox", { name: "نشانی منبع" }), "http://maker.example/p.jpg")
    await user.click(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" }))

    expect(await screen.findByText("نشانی منبع باید با https:// شروع شود.")).toBeTruthy()
  })

  it("refuses an unsupported or oversized file before sending", async () => {
    installFetch(() => products)
    const user = userEvent.setup({ applyAccept: false })
    renderScreen(<MediaUpload onCreated={jest.fn()} />)

    await user.upload(
      screen.getByLabelText("فایل تصویر"),
      new File(["GIF89a"], "anim.gif", { type: "image/gif" }),
    )
    await user.click(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" }))
    expect(
      await screen.findByText("فقط عکس‌های جی‌پِگ، پی‌ان‌جی یا وب‌پی پذیرفته می‌شوند."),
    ).toBeTruthy()

    const huge = new File([new Uint8Array(12 * 1024 * 1024 + 1)], "huge.jpg", {
      type: "image/jpeg",
    })
    await user.upload(screen.getByLabelText("فایل تصویر"), huge)
    await user.click(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" }))
    expect(await screen.findByText("حجم فایل بیشتر از ۱۲ مگابایت است.")).toBeTruthy()
  })

  it("says so when no product matches", async () => {
    installFetch(() => respond(200, { products: [] }))
    const user = userEvent.setup()
    renderScreen(<MediaUpload onCreated={jest.fn()} />)

    await user.type(screen.getByRole("searchbox", { name: "جستجوی محصول" }), "ناموجود")
    await user.click(screen.getByRole("button", { name: "جستجو" }))

    expect(await screen.findByText("محصولی با این نام پیدا نشد.")).toBeTruthy()
  })

  it("uploads once while pending and explains a refused image", async () => {
    const upload = deferred<FakeResponse>()
    const fetches = installFetch((call) => (call.method === "POST" ? upload.promise : products))
    const user = userEvent.setup()
    renderScreen(<MediaUpload onCreated={jest.fn()} />)

    await fillValidForm(user)
    await user.click(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" }))
    const pending = await screen.findByRole("button", { name: "در حال بارگذاری…" })
    expect(pending).toHaveProperty("disabled", true)
    await user.click(pending)
    expect(fetches.posts()).toHaveLength(1)

    upload.resolve(respond(400, { message: "Catalog media image is too small" }))
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("تصویر یا اطلاعات منبع پذیرفته نشد")
    expect(within(alert).queryByText(/[A-Za-z]{3,}/)).toBeNull()
    expect(screen.getByRole("button", { name: "بارگذاری و آماده‌سازی" })).toHaveProperty(
      "disabled",
      false,
    )
  })
})
