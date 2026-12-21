/** @jest-environment jsdom */
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ReviewModeration } from "../review-moderation"
import {
  deferred,
  type FakeResponse,
  installFetch,
  renderScreen,
  respond,
} from "./harness"

const review = (overrides: Record<string, unknown> = {}) => ({
  id: "review_1",
  display_name: "مریم",
  text: "بافت سبکی دارد و پوستم را خشک نکرد.",
  state: "pending",
  verification: "unverified",
  submitted_at: "2026-09-20T10:00:00.000Z",
  revision: 0,
  moderated_by: null,
  moderated_at: null,
  rejection_reason: null,
  replies: [],
  product: { id: "prod_1", title: "کرم آبرسان" },
  ...overrides,
})

const queue = (reviews: unknown[], count = reviews.length) =>
  respond(200, { reviews, count })

const openReview = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(await screen.findByRole("button", { name: `بررسی دیدگاه ${name}` }))
  return screen.findByRole("dialog")
}

describe("ReviewModeration", () => {
  it("shows loading, then the pending queue with verification in words, right to left", async () => {
    const list = deferred<FakeResponse>()
    const fetches = installFetch(() => list.promise)
    const { container } = renderScreen(<ReviewModeration />)

    expect(screen.getByText("در حال بارگذاری دیدگاه‌ها…").getAttribute("role")).toBe("status")
    const root = container.querySelector("[dir]")
    expect(root?.getAttribute("dir")).toBe("rtl")
    expect(root?.getAttribute("lang")).toBe("fa")

    list.resolve(
      queue([
        review(),
        review({
          id: "review_2",
          display_name: "سارا",
          verification: "verified_purchase",
        }),
      ]),
    )

    const rows = await screen.findAllByRole("row")
    expect(rows).toHaveLength(3)
    for (const tab of screen.getAllByRole("tab")) {
      expect(document.getElementById(tab.getAttribute("aria-controls") ?? "")).not.toBeNull()
    }
    expect(rows[1].closest("[role=tabpanel]")).not.toBeNull()
    expect(within(rows[1]).getByText("کرم آبرسان")).toBeTruthy()
    expect(within(rows[1]).getByText("خرید تأییدنشده")).toBeTruthy()
    expect(within(rows[1]).queryByText("خرید تأییدشده")).toBeNull()
    expect(within(rows[2]).getByText("خرید تأییدشده")).toBeTruthy()
    expect(within(rows[1]).getByText(/۲۹ شهریور ۱۴۰۵/)).toBeTruthy()
    expect(fetches.gets()[0].url).toBe(
      "/admin/product-reviews?state=pending&limit=20&offset=0",
    )
  })

  it("announces a refused load in Persian", async () => {
    installFetch(() => respond(403, { code: "operator_mfa_not_enrolled" }))
    renderScreen(<ReviewModeration />)

    expect((await screen.findByRole("alert")).textContent).toContain(
      "ورود دومرحله‌ای را فعال کنید",
    )
  })

  it("says so when the list is empty", async () => {
    installFetch(() => queue([]))
    renderScreen(<ReviewModeration />)

    expect(await screen.findByText("دیدگاهی در این فهرست نیست.")).toBeTruthy()
  })

  it("pages through a long queue", async () => {
    const fetches = installFetch(() => queue([review()], 45))
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    expect(await screen.findByText("صفحه‌ی ۱ از ۳")).toBeTruthy()
    expect(screen.getByRole("button", { name: "صفحه‌ی قبل" })).toHaveProperty("disabled", true)
    await user.click(screen.getByRole("button", { name: "صفحه‌ی بعد" }))

    await waitFor(() =>
      expect(fetches.gets().at(-1)?.url).toBe(
        "/admin/product-reviews?state=pending&limit=20&offset=20",
      ),
    )
  })

  it("approves only after confirmation, bound to the review revision", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(200, { review: {} }) : queue([review()]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    const drawer = await openReview(user, "مریم")
    expect(drawer.getAttribute("dir")).toBe("rtl")
    expect(drawer.getAttribute("lang")).toBe("fa")
    expect(within(drawer).getByText("بافت سبکی دارد و پوستم را خشک نکرد.")).toBeTruthy()
    expect(within(drawer).getByText("خرید تأییدنشده")).toBeTruthy()

    await user.click(within(drawer).getByRole("button", { name: "پذیرفتن" }))
    const prompt = await screen.findByRole("alertdialog", { name: "این دیدگاه پذیرفته شود؟" })
    expect(prompt.getAttribute("dir")).toBe("rtl")
    expect(prompt.textContent).toContain("خرید تأییدنشده")
    await user.click(within(prompt).getByRole("button", { name: "انصراف" }))
    expect(fetches.posts()).toHaveLength(0)

    await user.click(within(drawer).getByRole("button", { name: "پذیرفتن" }))
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "بله، پذیرفته شود",
      }),
    )

    await waitFor(() => expect(fetches.posts()).toHaveLength(1))
    expect(fetches.posts()[0]).toEqual({
      url: "/admin/product-reviews/review_1/approve",
      method: "POST",
      body: { expectedRevision: 0 },
    })
    expect((await screen.findByText("دیدگاه پذیرفته شد.")).closest("[role=status]")).toBeTruthy()
    await waitFor(() => expect(fetches.gets()).toHaveLength(2))
  })

  it("requires a rejection reason and announces the problem on the field", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(200, { review: {} }) : queue([review()]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    const drawer = await openReview(user, "مریم")
    await user.click(within(drawer).getByRole("button", { name: "ردکردن" }))
    const reason = within(drawer).getByRole("textbox", { name: "دلیل رد" })
    await user.type(reason, "   ")
    await user.click(within(drawer).getByRole("button", { name: "ثبت رد" }))

    expect(reason.getAttribute("aria-invalid")).toBe("true")
    const describedBy = reason.getAttribute("aria-describedby")
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe(
      "دلیل رد را بنویسید.",
    )
    expect(screen.queryByRole("alertdialog")).toBeNull()

    await user.clear(reason)
    await user.type(reason, "ادعای درمانی دارد")
    await user.click(within(drawer).getByRole("button", { name: "ثبت رد" }))
    await user.click(
      within(await screen.findByRole("alertdialog", { name: "این دیدگاه رد شود؟" })).getByRole(
        "button",
        { name: "بله، رد شود" },
      ),
    )

    await waitFor(() => expect(fetches.posts()).toHaveLength(1))
    expect(fetches.posts()[0]).toEqual({
      url: "/admin/product-reviews/review_1/reject",
      method: "POST",
      body: { expectedRevision: 0, rejectionReason: "ادعای درمانی دارد" },
    })
    expect(await screen.findByText("دیدگاه رد شد.")).toBeTruthy()
  })

  it("refuses a stale decision in words, stops further actions and reloads the queue", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(409) : queue([review()]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    const drawer = await openReview(user, "مریم")
    await user.click(within(drawer).getByRole("button", { name: "پذیرفتن" }))
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "بله، پذیرفته شود",
      }),
    )

    expect((await within(drawer).findByRole("alert")).textContent).toContain(
      "این مورد در این فاصله تغییر کرده است",
    )
    expect(within(drawer).getByRole("button", { name: "پذیرفتن" })).toHaveProperty(
      "disabled",
      true,
    )
    await waitFor(() => expect(fetches.gets()).toHaveLength(2))
  })

  it("cannot send a decision twice while one is pending", async () => {
    const decision = deferred<FakeResponse>()
    const fetches = installFetch((call) =>
      call.method === "POST" ? decision.promise : queue([review()]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    const drawer = await openReview(user, "مریم")
    await user.click(within(drawer).getByRole("button", { name: "پذیرفتن" }))
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "بله، پذیرفته شود",
      }),
    )

    const pendingButton = await within(drawer).findByRole("button", { name: "در حال ثبت…" })
    expect(pendingButton).toHaveProperty("disabled", true)
    expect(within(drawer).getByRole("button", { name: "ردکردن" })).toHaveProperty(
      "disabled",
      true,
    )
    await user.click(pendingButton)
    expect(fetches.posts()).toHaveLength(1)

    decision.resolve(respond(200, { review: {} }))
    expect(await screen.findByText("دیدگاه پذیرفته شد.")).toBeTruthy()
  })

  it("writes one official reply for an approved review, bound to its revision", async () => {
    const approved = review({ state: "approved", revision: 1 })
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(200, { review: {} }) : queue([approved]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    await user.click(await screen.findByRole("tab", { name: "پذیرفته‌شده" }))
    await waitFor(() =>
      expect(fetches.gets().at(-1)?.url).toContain("state=approved"),
    )
    const drawer = await openReview(user, "مریم")
    expect(within(drawer).queryByRole("button", { name: "پذیرفتن" })).toBeNull()

    const reply = within(drawer).getByRole("textbox", { name: "پاسخ رسمی فروشگاه" })
    await user.click(within(drawer).getByRole("button", { name: "ثبت پاسخ رسمی" }))
    expect(reply.getAttribute("aria-invalid")).toBe("true")

    await user.type(reply, "ممنون از توضیح دقیق شما.")
    await user.click(within(drawer).getByRole("button", { name: "ثبت پاسخ رسمی" }))
    await user.click(
      within(await screen.findByRole("alertdialog", { name: "پاسخ رسمی ثبت شود؟" })).getByRole(
        "button",
        { name: "بله، ثبت شود" },
      ),
    )

    await waitFor(() => expect(fetches.posts()).toHaveLength(1))
    expect(fetches.posts()[0]).toEqual({
      url: "/admin/product-reviews/review_1/reply",
      method: "POST",
      body: { expectedRevision: 1, text: "ممنون از توضیح دقیق شما." },
    })
    expect(await screen.findByText("پاسخ رسمی ثبت شد.")).toBeTruthy()
  })

  it("shows an existing reply read-only and offers no second one", async () => {
    installFetch(() =>
      queue([
        review({
          state: "approved",
          revision: 2,
          replies: [
            {
              id: "reviewreply_1",
              text: "از انتخاب شما سپاسگزاریم.",
              replied_by: "user_operator",
              replied_at: "2026-09-21T08:00:00.000Z",
            },
          ],
        }),
      ]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    await user.click(await screen.findByRole("tab", { name: "پذیرفته‌شده" }))
    const drawer = await openReview(user, "مریم")

    expect(within(drawer).getByText("از انتخاب شما سپاسگزاریم.")).toBeTruthy()
    expect(within(drawer).queryByRole("textbox")).toBeNull()
    expect(within(drawer).queryByRole("button", { name: "ثبت پاسخ رسمی" })).toBeNull()
  })

  it("shows why a rejected review was refused", async () => {
    installFetch(() =>
      queue([
        review({
          state: "rejected",
          revision: 1,
          rejection_reason: "ادعای درمانی دارد",
          moderated_at: "2026-09-21T08:00:00.000Z",
        }),
      ]),
    )
    const user = userEvent.setup()
    renderScreen(<ReviewModeration />)

    await user.click(await screen.findByRole("tab", { name: "ردشده" }))
    const drawer = await openReview(user, "مریم")

    expect(within(drawer).getByText("ادعای درمانی دارد")).toBeTruthy()
    expect(within(drawer).queryByRole("button", { name: "پذیرفتن" })).toBeNull()
  })
})
