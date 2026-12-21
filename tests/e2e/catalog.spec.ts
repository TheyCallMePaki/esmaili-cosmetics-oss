import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"

// Runs against tests/e2e/fixtures/catalog-backend.mjs: 30 synthetic products,
// 24 per page, 8 from the "cinere" brand, 6 serums. Products 10, 20 and 30 are sold
// out; two of them are from "lafarrerr" (8 products).
const results = (page: Page) => page.getByRole("list", { name: "محصولات" })

// A tick before hydration is a plain form change, not a filter. Wait until React has
// attached to the element before driving client-side behavior.
const hydrated = (page: Page, selector: string) =>
  page.waitForFunction(
    (target) => {
      const element = document.querySelector(target)
      return !!element && Object.keys(element).some((key) => key.startsWith("__reactProps$"))
    },
    selector,
  )

test("shop lists rows by default and switches to a canonical grid view", async ({ page }) => {
  await page.goto("/shop")
  await expect(page.getByRole("heading", { level: 1, name: "همه محصولات" })).toBeVisible()
  await expect(results(page)).toHaveAttribute("data-view", "list")
  await expect(results(page).getByRole("listitem")).toHaveCount(24)

  await page.getByRole("group", { name: "نحوه نمایش" }).getByRole("link", { name: "شبکه" }).click()
  await expect(page).toHaveURL(/\/shop\?view=grid$/)
  await expect(results(page)).toHaveAttribute("data-view", "grid")
})

test("desktop filter column sits on the RTL start side and writes canonical URLs", async ({ page, isMobile }) => {
  test.skip(isMobile, "the column appears from 1024px")
  await page.goto("/shop")
  const column = page.getByRole("complementary", { name: "فیلترها" })
  const columnBox = await column.boundingBox()
  const resultsBox = await results(page).boundingBox()
  expect(columnBox!.x).toBeGreaterThan(resultsBox!.x)

  await hydrated(page, "#catalog-filters-column input[value='cinere']")
  await column.getByRole("checkbox", { name: /Cinere/u }).check()
  await expect(page).toHaveURL(/\/shop\?brand=cinere$/)
  await expect(results(page).getByRole("listitem")).toHaveCount(8)

  await page.getByRole("link", { name: "حذف فیلتر برند: Cinere" }).click()
  await expect(page).toHaveURL(/\/shop$/)
  await expect(results(page).getByRole("listitem")).toHaveCount(24)
})

test("sold-out products stay listed, muted, until the only-available switch hides them", async ({ page, isMobile }) => {
  test.skip(isMobile, "the switch sits in the desktop column; the sheet shares the same form")
  await page.goto("/shop?brand=lafarrerr")
  await expect(results(page).getByRole("listitem")).toHaveCount(8)
  const soldOut = results(page).locator("[data-availability='out_of_stock']")
  await expect(soldOut).toHaveCount(2)
  await expect(soldOut.first()).toContainText("ناموجود")
  expect(await soldOut.first().locator("img").evaluate((image) => getComputedStyle(image).opacity)).toBe("0.55")

  await hydrated(page, "#catalog-filters-column input[name='availability']")
  await page.getByRole("complementary", { name: "فیلترها" }).getByRole("switch", { name: "فقط کالاهای موجود" }).check()
  await expect(page).toHaveURL(/\/shop\?brand=lafarrerr&availability=available$/)
  await expect(results(page).getByRole("listitem")).toHaveCount(6)
  await expect(results(page).locator("[data-availability='out_of_stock']")).toHaveCount(0)
  await expect(page.getByRole("link", { name: "حذف فیلتر فقط کالاهای موجود" })).toBeVisible()
})

test("phone filter sheet applies, closes, and returns focus to its trigger", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the sheet replaces the column below 1024px")
  await page.goto("/shop")
  await hydrated(page, "button[aria-haspopup='dialog']")
  await page.getByRole("button", { name: "فیلترها" }).click()
  const sheet = page.getByRole("dialog", { name: "فیلترها" })
  await expect(sheet).toBeVisible()
  await sheet.getByRole("checkbox", { name: /خشکی/u }).check()
  await sheet.getByRole("button", { name: "نمایش نتایج" }).click()
  await expect(page).toHaveURL(/\/shop\?concern=dryness$/)
  await expect(sheet).not.toBeVisible()

  const trigger = page.getByRole("button", { name: "فیلترها (۱)" })
  await trigger.click()
  await expect(page.getByRole("dialog", { name: "فیلترها" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog", { name: "فیلترها" })).not.toBeVisible()
  await expect(trigger).toBeFocused()
})

test("phone chip row stays under the sticky header while scrolling", async ({ page, isMobile }) => {
  test.skip(!isMobile, "sticky chip row is the phone presentation")
  await page.goto("/shop")
  await page.mouse.wheel(0, 1600)
  await expect
    .poll(async () => {
      const header = await page.getByRole("banner").boundingBox()
      const row = await page.getByRole("button", { name: "فیلترها" }).boundingBox()
      return header && row ? row.y >= header.y + header.height - 1 && row.y < header.y + header.height + 20 : false
    })
    .toBe(true)
})

test("header search opens results with grouped suggestions", async ({ page, isMobile }) => {
  await page.goto(isMobile ? "/search" : "/")
  const field = isMobile
    ? page.getByRole("main").getByRole("combobox", { name: "جست‌وجو در فروشگاه" })
    : page.getByRole("banner").getByRole("combobox", { name: "جست‌وجو در فروشگاه" })
  await field.fill("Cinere")
  await field.press("Enter")
  await expect(page).toHaveURL(/\/search\?q=Cinere$/)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("نتایج برای «Cinere»")
  await expect(page.getByRole("navigation", { name: "پیشنهادها" }).getByRole("link", { name: "برند: Cinere" })).toBeVisible()
  await expect(results(page).getByRole("listitem")).toHaveCount(8)
})

// Design map S4: the phone reaches the combobox on /search, the desktop in the header.
const suggestionField = async (page: Page, isMobile: boolean) => {
  await page.goto(isMobile ? "/search" : "/")
  await hydrated(page, isMobile ? "#search-page-query" : "#site-search")
  return (isMobile ? page.getByRole("main") : page.getByRole("banner")).getByRole("combobox", { name: "جست‌وجو در فروشگاه" })
}

test("live suggestions are grouped real matches that the keyboard can open", async ({ page, isMobile }) => {
  const field = await suggestionField(page, isMobile)
  await field.fill("cinere")
  const listbox = page.getByRole("listbox", { name: "پیشنهادهای جست‌وجو" })
  await expect(listbox).toBeVisible()
  await expect(field).toHaveAttribute("aria-expanded", "true")
  await expect(listbox.getByRole("group", { name: "محصولات" }).getByRole("option")).toHaveCount(8)
  await expect(listbox.getByRole("group", { name: "برندها" }).getByRole("option")).toHaveText(["Cinere"])
  await expect(listbox.getByRole("group", { name: "دسته‌بندی‌ها" })).toHaveCount(0)
  await expect(page.getByRole("status").filter({ hasText: "پیشنهاد" })).toHaveText("۹ پیشنهاد")

  await field.press("ArrowUp")
  const brand = listbox.getByRole("option", { name: "Cinere" })
  await expect(brand).toHaveAttribute("aria-selected", "true")
  await expect(field).toHaveAttribute("aria-activedescendant", (await brand.getAttribute("id"))!)
  await field.press("Escape")
  await expect(listbox).toBeHidden()
  await field.press("ArrowDown")
  await field.press("ArrowUp")
  await field.press("Enter")
  await expect(page).toHaveURL(/\/brands\/cinere$/)
})

test("suggestions never invent a match", async ({ page, isMobile }) => {
  const field = await suggestionField(page, isMobile)
  await field.fill("zzzz")
  await expect(page.getByRole("status").filter({ hasText: "پیشنهاد" })).toHaveText("پیشنهادی پیدا نشد")
  await expect(field).toHaveAttribute("aria-expanded", "false")
  await expect(page.getByRole("option")).toHaveCount(0)
  await field.press("Enter")
  await expect(page).toHaveURL(/\/search\?q=zzzz$/)
})

test("an open suggestion list has no serious axe violations and stays inside the viewport", async ({ page, isMobile }) => {
  const field = await suggestionField(page, isMobile)
  await field.fill("cinere")
  const listbox = page.getByRole("listbox", { name: "پیشنهادهای جست‌وجو" })
  await expect(listbox).toBeVisible()
  const report = await new AxeBuilder({ page }).analyze()
  expect(report.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([])
  const box = (await listbox.boundingBox())!
  const viewport = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
  const size = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }))
  expect(size.scroll).toBe(size.client)
})

test("search and category results lead to the product page", async ({ page }) => {
  await page.goto("/search?q=Cinere")
  await results(page).getByRole("link", { name: "کرم آبرسان 1", exact: true }).click()
  await expect(page).toHaveURL(/\/products\/cinere-1$/)
  await expect(page.getByRole("heading", { level: 1, name: "کرم آبرسان 1" })).toBeVisible()

  await page.goto("/categories/sunscreens")
  await results(page).getByRole("link").first().click()
  await expect(page).toHaveURL(/\/products\/[a-z]+-\d+$/)
  await expect(page.getByRole("navigation", { name: "مسیر صفحه" }).getByRole("link", { name: "فروشگاه" })).toBeVisible()
})

test("a variant change moves to its URL and the server supplies its price and stock", async ({ page }) => {
  await page.goto("/products/cinere-1")
  const box = page.getByRole("region", { name: "کرم آبرسان 1" })
  await expect(box).toContainText("۱۵۰٬۰۰۰ تومان")
  await expect(page.getByRole("radio", { name: "۲۰۰ میلی‌لیتر (ناموجود)" })).toBeDisabled()

  await hydrated(page, "input[name='variant']")
  await page.getByRole("radio", { name: "۱۰۰ میلی‌لیتر" }).check()
  await expect(page).toHaveURL(/\/products\/cinere-1\?variant=variant_prod_01_1$/)
  await expect(box).toContainText("۴۱۰٬۰۰۰ تومان")
  await expect(box).toContainText("موجودی محدود")
  await expect(page.getByRole("radiogroup", { name: "حجم: ۱۰۰ میلی‌لیتر" })).toBeVisible()
})

test("gallery thumbnails are keyboard radios that swap the main image", async ({ page }) => {
  await page.goto("/products/cinere-1")
  const gallery = page.getByRole("group", { name: "تصاویر محصول" })
  const first = gallery.getByRole("radio", { name: "تصویر ۱ از ۲" })
  await first.focus()
  await page.keyboard.press("ArrowDown")
  await expect(gallery.getByRole("radio", { name: "تصویر ۲ از ۲" })).toBeChecked()
  await expect(gallery.getByRole("img", { name: "کرم آبرسان 1، تصویر ۲" })).toBeVisible()
  await expect(gallery.getByRole("img", { name: "کرم آبرسان Cinere" })).toBeHidden()
  const ring = await gallery.locator("label").nth(1).evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(ring).toBe("solid")
})

test("price and stock sit inside the first phone viewport", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone viewport")
  await page.goto("/products/cinere-1")
  const viewport = page.viewportSize()!
  const box = page.getByRole("region", { name: "کرم آبرسان 1" })
  await expect(box.locator("data")).toHaveText("۱۵۰٬۰۰۰ تومان")
  for (const part of [box.locator("data"), box.locator("p[data-state]")]) {
    const bounds = await part.boundingBox()
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height)
  }
})

test("reviews, the store reply, texture strip, and related slots render from the server", async ({ page }) => {
  await page.goto("/products/cinere-1")
  await expect(page.getByRole("region", { name: "بافت و اندازه" }).getByRole("figure")).toHaveCount(2)
  await expect(page.getByRole("group", { name: "پاسخ فروشگاه" })).toContainText("ممنون از نظر شما.")
  const related = page.getByRole("region", { name: "محصولات مرتبط" })
  await expect(related.getByRole("heading", { level: 3 })).toHaveText(["شامپو ملایم 5", "کرم آبرسان 6", "سرم آرام‌بخش 9"])
  await expect(related.locator("[data-why]")).toHaveText(["برای همین نیاز", "برای همین نیاز", "از همین برند"])
})

test("a removed product answers with the product 404 page", async ({ page }) => {
  const response = await page.goto("/products/removed-product")
  expect(response?.status()).toBe(404)
  await expect(page.getByRole("heading", { level: 1, name: "این محصول پیدا نشد" })).toBeVisible()
  await expect(page.getByRole("main").getByRole("link", { name: "فروشگاه" })).toHaveAttribute("href", "/shop")
})

test("empty merchandising, unknown taxonomy, and backend failure stay honest", async ({ page }) => {
  await page.goto("/shop/sale")
  await expect(page.getByRole("status")).toContainText("در حال حاضر محصول حراجی نداریم")

  await page.goto("/brands/not-a-brand")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("این صفحه پیدا نشد")

  await page.goto("/search?q=%D8%AE%D8%B7%D8%A7%DB%8C-%D8%A2%D8%B2%D9%85%D8%A7%DB%8C%D8%B4%DB%8C")
  await expect(page.getByRole("heading", { level: 1, name: "مشکلی پیش آمد" })).toBeVisible()
  await expect(page.getByRole("main")).not.toContainText("catalog_x")
  await expect(page.getByRole("button", { name: "تلاش دوباره" })).toBeVisible()
})

test("a product row is one keyboard stop with a visible focus ring", async ({ page }) => {
  await page.goto("/shop")
  const first = results(page).getByRole("link").first()
  await first.focus()
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Tab")
  await expect(first).toBeFocused()
  const outline = await first.evaluate((element) => getComputedStyle(element, "::after").outlineStyle)
  expect(outline).toBe("solid")
})

test("results load without layout shift", async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as unknown as { __cls: number }
    target.__cls = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!entry.hadRecentInput) target.__cls += entry.value
      }
    }).observe({ type: "layout-shift", buffered: true })
  })
  await page.goto("/shop?view=grid")
  await page.waitForLoadState("load")
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1)
})

for (const path of ["/shop", "/shop?view=grid", "/search?q=Cinere", "/brands", "/concerns/dryness", "/products/cinere-1"]) {
  test(`${path} has no serious or critical axe violations`, async ({ page }) => {
    await page.goto(path)
    const report = await new AxeBuilder({ page }).analyze()
    expect(report.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([])
  })
}

for (const width of [320, 390]) {
  for (const path of ["/shop", "/shop?view=grid", "/search?q=Cinere", "/products/cinere-1"]) {
    test(`${path} has no horizontal page scroll at ${width}px`, async ({ page, isMobile }) => {
      test.skip(!isMobile, "phone widths")
      await page.setViewportSize({ width, height: 800 })
      await page.goto(path)
      const size = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }))
      expect(size.scroll).toBe(size.client)
    })
  }
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("numbered pages are real links", async ({ page }) => {
    await page.goto("/shop")
    const pager = page.getByRole("navigation", { name: "صفحه‌بندی" })
    await expect(pager).toContainText("صفحه ۱ از ۲")
    await pager.getByRole("link", { name: "صفحه ۲" }).click()
    await expect(page).toHaveURL(/\/shop\?page=2$/)
    await expect(results(page).getByRole("listitem")).toHaveCount(6)
  })

  test("the variant form submits and the server renders that variant's price", async ({ page }) => {
    await page.goto("/products/cinere-1")
    await page.getByRole("radio", { name: "۱۰۰ میلی‌لیتر" }).check()
    await page.getByRole("button", { name: "نمایش قیمت" }).click()
    await expect(page).toHaveURL(/\/products\/cinere-1\?variant=variant_prod_01_1$/)
    await expect(page.getByRole("region", { name: "کرم آبرسان 1" })).toContainText("۴۱۰٬۰۰۰ تومان")
  })

  test("the gallery swaps images through CSS alone", async ({ page }) => {
    await page.goto("/products/cinere-1")
    const gallery = page.getByRole("group", { name: "تصاویر محصول" })
    await gallery.locator("label").nth(1).click()
    await expect(gallery.getByRole("img", { name: "کرم آبرسان 1، تصویر ۲" })).toBeVisible()
  })

  test("the filter form submits and the server canonicalizes the URL", async ({ page, isMobile }) => {
    test.skip(isMobile, "the phone sheet needs JavaScript to open")
    await page.goto("/shop?sort=price_asc")
    const column = page.getByRole("complementary", { name: "فیلترها" })
    await column.getByRole("checkbox", { name: /Cinere/u }).check()
    await column.getByRole("button", { name: "اعمال فیلترها" }).click()
    await expect(page).toHaveURL(/\/shop\?brand=cinere&sort=price_asc$/)
    await expect(results(page).getByRole("listitem")).toHaveCount(8)
  })
})

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" })

  test("catalog surfaces contain no auto-advancing element", async ({ page }) => {
    await page.goto("/shop")
    await expect(page.locator("[data-auto-advance='true']")).toHaveCount(0)
    await expect(results(page)).toBeVisible()
    await page.goto("/products/cinere-1")
    await expect(page.locator("[data-auto-advance='true']")).toHaveCount(0)
    await expect(page.getByRole("group", { name: "تصاویر محصول" })).toBeVisible()
  })
})
