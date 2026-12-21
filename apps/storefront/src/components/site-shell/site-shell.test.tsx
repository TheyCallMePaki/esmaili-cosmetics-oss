import { fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { SiteShell } from "./site-shell"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")) }
})

describe("SiteShell", () => {
  it("renders public landmarks and the physical-store route", () => {
    render(<SiteShell><h1>خانه</h1></SiteShell>)
    expect(screen.getByRole("banner")).toBeInTheDocument()
    expect(screen.getByRole("main")).toHaveTextContent("خانه")
    expect(screen.getByRole("contentinfo")).toBeInTheDocument()
    expect(screen.getAllByRole("link", { name: "خرید حضوری" })[0]).toHaveAttribute("href", "/contact")
  })

  it("opens and closes the labelled mobile navigation dialog", () => {
    render(<SiteShell><p>content</p></SiteShell>)
    fireEvent.click(screen.getByRole("button", { name: "باز کردن منو" }))
    const dialog = screen.getByRole("dialog", { name: "منوی اصلی" })
    expect(dialog).toHaveAttribute("open")
    fireEvent.click(screen.getByRole("button", { name: "بستن منو" }))
    expect(dialog).not.toHaveAttribute("open")
  })

  it("marks the brand with a name-agnostic SVG glyph and keeps the configured name", () => {
    const { container } = render(<SiteShell><p>content</p></SiteShell>)
    const home = screen.getByRole("link", { name: "Esmaili Cosmetics، صفحه اصلی" })
    const glyph = home.querySelector("svg")
    expect(glyph).not.toBeNull()
    expect(glyph).toHaveAttribute("aria-hidden", "true")
    expect(home).not.toHaveTextContent("EC")
    expect(container.querySelector("header")).toHaveAttribute("data-sticky", "true")
  })

  it("offers a labelled search combobox whose form opens the search page", () => {
    render(<SiteShell><p>content</p></SiteShell>)
    const search = screen.getByRole("search")
    expect(search).toHaveAttribute("action", "/search")
    expect(screen.getByRole("combobox", { name: "جست‌وجو در فروشگاه" })).toHaveAttribute("name", "q")
  })

  it("keeps placeholder trust text out of the footer", () => {
    render(<SiteShell><p>content</p></SiteShell>)
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("نمادهای اعتماد")
  })
})
