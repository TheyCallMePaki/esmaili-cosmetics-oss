import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

test("renders the Persian RTL public shell", async ({ page }) => {
  await page.goto("/")
  await expect(page.locator("html")).toHaveAttribute("lang", "fa")
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("مراقبت آگاهانه، خرید مطمئن")
  await expect(page.getByRole("link", { name: "خرید حضوری" }).first()).toHaveAttribute(
    "href",
    "/contact",
  )
})

test("mobile menu works without hover", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile project only")
  await page.goto("/")
  const trigger = page.getByRole("button", { name: "باز کردن منو" })
  await trigger.click()
  await expect(page.getByRole("dialog", { name: "منوی اصلی" })).toBeVisible()
  await page.getByRole("button", { name: "بستن منو" }).click()
  await expect(page.getByRole("dialog", { name: "منوی اصلی" })).not.toBeVisible()

  await trigger.click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog", { name: "منوی اصلی" })).not.toBeVisible()
  await expect(trigger).toBeFocused()
})

test("390px layout has no horizontal overflow", async ({ page, isMobile }) => {
  test.skip(!isMobile, "small-phone project only")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")

  const viewport = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))

  expect(viewport.scrollWidth).toBe(viewport.clientWidth)
})

test("has no serious or critical axe violations", async ({ page }) => {
  await page.goto("/")
  const results = await new AxeBuilder({ page }).analyze()

  expect(
    results.violations.filter(
      (item) => item.impact === "serious" || item.impact === "critical",
    ),
  ).toEqual([])
})

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" })

  test("keeps the shell usable and contains no autoplay surface", async ({ page }) => {
    await page.goto("/")
    await expect(page.locator("[data-auto-advance='true']")).toHaveCount(0)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  })
})
