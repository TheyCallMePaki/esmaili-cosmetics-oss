import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SearchForm } from "./search-form"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

const fetchMock = vi.fn()

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const suggestions = {
  products: [
    { handle: "cinere-hydrating-cream", name: "کرم آبرسان سینره" },
    { handle: "cinere-cleanser", name: "پاک‌کننده سینره" },
  ],
  brands: [{ handle: "cinere", name: "Cinere" }],
  categories: [],
  concerns: [{ handle: "dryness", name: "خشکی" }],
}

const input = () => screen.getByRole("combobox", { name: "جست‌وجو در فروشگاه" })

const type = async (value: string, wait = 250) => {
  fireEvent.change(input(), { target: { value } })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(wait)
  })
}

const openWith = async (body: unknown = suggestions) => {
  fetchMock.mockResolvedValue(jsonResponse(body))
  render(<SearchForm id="site-search" />)
  await type("cinere")
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
  push.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("SearchForm", () => {
  it("renders a plain GET search form on the server, before any script runs", () => {
    const html = renderToString(<SearchForm id="site-search" />)

    expect(html).toContain('action="/search"')
    expect(html).toContain('method="get"')
    expect(html).toContain('name="q"')
    expect(html).toContain('type="search"')
    expect(html).not.toContain("combobox")
  })

  it("becomes an ARIA combobox once hydrated, with its list collapsed", () => {
    render(<SearchForm id="site-search" />)

    const field = input()
    expect(field).toHaveAttribute("aria-autocomplete", "list")
    expect(field).toHaveAttribute("aria-expanded", "false")
    expect(field).not.toHaveAttribute("aria-activedescendant")
    expect(document.getElementById(field.getAttribute("aria-controls") ?? "")).not.toBeNull()
  })

  it("asks the server nothing for fewer than two characters", async () => {
    render(<SearchForm id="site-search" />)

    await type(" a ", 1_000)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(input()).toHaveAttribute("aria-expanded", "false")
  })

  it("waits for a 250 ms pause, then asks once for the latest text", async () => {
    fetchMock.mockResolvedValue(jsonResponse(suggestions))
    render(<SearchForm id="site-search" />)

    await type("ci", 100)
    await type("cin", 100)
    expect(fetchMock).not.toHaveBeenCalled()
    await type("cine")

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/search/suggestions?q=cine")
  })

  it("groups real matches by kind, hides empty groups, and announces the count politely", async () => {
    await openWith()

    expect(input()).toHaveAttribute("aria-expanded", "true")
    const listbox = screen.getByRole("listbox", { name: "پیشنهادهای جست‌وجو" })
    const products = within(listbox).getByRole("group", { name: "محصولات" })
    expect(within(products).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "کرم آبرسان سینره",
      "پاک‌کننده سینره",
    ])
    expect(within(listbox).getByRole("group", { name: "برندها" })).toHaveTextContent("Cinere")
    expect(within(listbox).getByRole("group", { name: "کاربردها" })).toHaveTextContent("خشکی")
    expect(within(listbox).queryByRole("group", { name: "دسته‌بندی‌ها" })).toBeNull()
    expect(screen.getByRole("status")).toHaveTextContent("۴ پیشنهاد")
  })

  it("moves the active option with the arrow keys and wraps at both ends", async () => {
    await openWith()
    const options = screen.getAllByRole("option")

    fireEvent.keyDown(input(), { key: "ArrowDown" })
    expect(input()).toHaveAttribute("aria-activedescendant", options[0]?.id)
    expect(options[0]).toHaveAttribute("aria-selected", "true")

    fireEvent.keyDown(input(), { key: "ArrowUp" })
    expect(input()).toHaveAttribute("aria-activedescendant", options[3]?.id)
    expect(options[0]).toHaveAttribute("aria-selected", "false")

    fireEvent.keyDown(input(), { key: "ArrowDown" })
    expect(input()).toHaveAttribute("aria-activedescendant", options[0]?.id)
  })

  it("scrolls the active option into view inside the capped list", async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    await openWith()

    fireEvent.keyDown(input(), { key: "ArrowUp" })

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" })
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole("option", { name: "خشکی" }))
  })

  it("opens the active option on Enter instead of submitting the search", async () => {
    await openWith()

    fireEvent.keyDown(input(), { key: "ArrowDown" })
    fireEvent.keyDown(input(), { key: "ArrowDown" })
    fireEvent.keyDown(input(), { key: "ArrowDown" })
    const notPrevented = fireEvent.keyDown(input(), { key: "Enter" })

    expect(notPrevented).toBe(false)
    expect(push).toHaveBeenCalledWith("/brands/cinere")
    expect(input()).toHaveAttribute("aria-expanded", "false")
  })

  it("lets Enter submit the search to /search when no option is active", async () => {
    await openWith()

    const notPrevented = fireEvent.keyDown(input(), { key: "Enter" })

    expect(notPrevented).toBe(true)
    expect(push).not.toHaveBeenCalled()
  })

  it("links every kind to its own page", async () => {
    await openWith({ ...suggestions, categories: [{ handle: "cleansers", name: "پاک‌کننده" }] })

    for (const [name, href] of [
      ["کرم آبرسان سینره", "/products/cinere-hydrating-cream"],
      ["Cinere", "/brands/cinere"],
      ["پاک‌کننده", "/categories/cleansers"],
      ["خشکی", "/concerns/dryness"],
    ] as const) {
      push.mockReset()
      fireEvent.keyDown(input(), { key: "ArrowDown" })
      const option = screen.getByRole("option", { name })
      expect(fireEvent.mouseDown(option)).toBe(false)
      fireEvent.click(option)
      expect(push).toHaveBeenCalledWith(href)
    }
  })

  it("closes on Escape and reopens with ArrowDown", async () => {
    await openWith()

    fireEvent.keyDown(input(), { key: "ArrowDown" })
    fireEvent.keyDown(input(), { key: "Escape" })
    expect(input()).toHaveAttribute("aria-expanded", "false")
    expect(input()).not.toHaveAttribute("aria-activedescendant")
    expect(screen.queryByRole("listbox")).toBeNull()

    fireEvent.keyDown(input(), { key: "ArrowDown" })
    expect(input()).toHaveAttribute("aria-expanded", "true")
    expect(input()).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[0]?.id)
  })

  it("closes when focus leaves the field", async () => {
    await openWith()

    fireEvent.blur(input())

    expect(input()).toHaveAttribute("aria-expanded", "false")
  })

  it("shows no list and says so when nothing matches", async () => {
    await openWith({ products: [], brands: [], categories: [], concerns: [] })

    expect(input()).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByRole("option")).toBeNull()
    expect(screen.getByRole("status")).toHaveTextContent("پیشنهادی پیدا نشد")
  })

  it("stays quiet when the suggestion route fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "catalog_unavailable" }, 503))
    render(<SearchForm id="site-search" />)

    await type("cinere")

    expect(input()).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("drops entries that are not a real catalog handle and name", async () => {
    await openWith({
      products: [{ handle: "../admin", name: "x" }, { handle: "cinere-cleanser", name: "پاک‌کننده سینره" }, { handle: "ok" }],
      brands: "cinere",
      categories: [],
      concerns: [],
    })

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["پاک‌کننده سینره"])
  })

  it("abandons a slower earlier request so only the latest text is suggested", async () => {
    let answerFirst: (response: Response) => void = () => undefined
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { answerFirst = resolve }))
      .mockResolvedValueOnce(jsonResponse({ ...suggestions, products: [], concerns: [] }))
    render(<SearchForm id="site-search" />)

    await type("cinere")
    await type("cinere b")
    const firstSignal = (fetchMock.mock.calls[0]?.[1] as RequestInit).signal
    expect(firstSignal?.aborted).toBe(true)
    await act(async () => {
      answerFirst(jsonResponse(suggestions))
    })

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Cinere"])
  })
})
