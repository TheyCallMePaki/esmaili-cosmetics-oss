import { describe, expect, it } from "vitest"
import { primaryNavigation, storeConfig } from "./index"

describe("store configuration", () => {
  it("keeps the provisional business name in one typed source", () => {
    expect(storeConfig.identity.workingName).toBe("Esmaili Cosmetics")
    expect(storeConfig.identity.isProvisional).toBe(true)
  })

  it("locks Persian RTL and retail-only fulfillment", () => {
    expect(storeConfig.locale).toEqual({ language: "fa", locale: "fa-IR", direction: "rtl" })
    expect(storeConfig.fulfillment).toEqual({ pickup: true, tehranDelivery: true, nationwide: false })
  })

  it("keeps the store-visit destination public", () => {
    expect(primaryNavigation).toContainEqual({ label: "خرید حضوری", href: "/contact" })
  })
})
