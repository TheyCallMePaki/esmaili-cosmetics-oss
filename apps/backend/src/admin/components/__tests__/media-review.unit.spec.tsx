/** @jest-environment jsdom */
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { MediaReviewDetail, MediaReviewList } from "../media-review"
import {
  deferred,
  type FakeResponse,
  installFetch,
  renderScreen,
  respond,
} from "./harness"

const MASTER = "b".repeat(64)
const WIDTHS = [320, 640, 960, 1280]

const media = (overrides: Record<string, unknown> = {}) => ({
  id: "media_1",
  product: { id: "prod_1", title: "کرم آبرسان" },
  product_id: "prod_1",
  product_variant_id: null,
  purpose: "primary",
  alt_text: "نمای جلوی بسته",
  sort_order: 0,
  state: "review",
  revision: 3,
  master_digest_sha256: MASTER,
  master_width: 1280,
  master_height: 960,
  source_type: "manufacturer",
  source_url: "https://maker.example/p.jpg",
  store_owned_reference: null,
  permission_basis: "اجازه‌ی کتبی تولیدکننده برای فروشگاه",
  packaging_match_checklist: {
    brand: true,
    product_name: true,
    variant_or_size: true,
    packaging_version: true,
    notes: null,
  },
  source_recorded_at: "2026-09-20T10:00:00.000Z",
  processed_at: "2026-09-20T10:01:00.000Z",
  review_submitted_at: "2026-09-20T11:00:00.000Z",
  reviewed_at: null,
  rejection_reason: null,
  approved_at: null,
  created_at: "2026-09-20T10:00:00.000Z",
  derivatives: WIDTHS.flatMap((width) =>
    (["avif", "webp"] as const).map((format) => ({
      id: `mder_${format}${width}`,
      format,
      width,
      height: (width * 3) / 4,
      byte_size: 1000,
    })),
  ),
  ...overrides,
})

const renderList = () =>
  renderScreen(
    <MemoryRouter>
      <MediaReviewList />
    </MemoryRouter>,
  )

const REVIEWER_CHECKS = [
  "بسته‌بندی دست‌نخورده است و چیزی روی آن ویرایش نشده",
  "پس‌زمینه یکدست و تمیز است",
  "برش کامل است و بخشی از محصول بیرون نمانده",
]

describe("MediaReviewList", () => {
  it("shows the review queue with previews from the operator route, right to left", async () => {
    const list = deferred<FakeResponse>()
    const fetches = installFetch(() => list.promise)
    const { container } = renderList()

    expect(screen.getByText("در حال بارگذاری تصویرها…").getAttribute("role")).toBe("status")
    expect(container.querySelector("[dir]")?.getAttribute("dir")).toBe("rtl")
    expect(container.querySelector("[lang]")?.getAttribute("lang")).toBe("fa")
    list.resolve(respond(200, { media: [media()], count: 1 }))

    const rows = await screen.findAllByRole("row")
    expect(rows).toHaveLength(2)
    for (const tab of screen.getAllByRole("tab")) {
      expect(document.getElementById(tab.getAttribute("aria-controls") ?? "")).not.toBeNull()
    }
    const row = within(rows[1])
    expect(row.getByText("کرم آبرسان")).toBeTruthy()
    expect(row.getByText("تصویر اصلی")).toBeTruthy()
    expect(row.getByText("تولیدکننده")).toBeTruthy()
    const thumbnail = row.getByRole("img", { name: "نمای جلوی بسته" })
    expect(thumbnail.getAttribute("src")).toBe(
      "/admin/catalog-media/media_1/derivatives/mder_webp320",
    )
    expect(
      row.getByRole("link", { name: "بررسی تصویر کرم آبرسان" }).getAttribute("href"),
    ).toBe("/catalog-operations/media/media_1")
    expect(fetches.gets()[0].url).toBe("/admin/catalog-media?state=review&limit=20&offset=0")
    expect(screen.getByRole("link", { name: "افزودن تصویر" }).getAttribute("href")).toBe(
      "/catalog-operations/media/new",
    )
  })

  it("switches between reviewable states", async () => {
    const fetches = installFetch(() => respond(200, { media: [], count: 0 }))
    const user = userEvent.setup()
    renderList()

    expect(await screen.findByText("تصویری در این فهرست نیست.")).toBeTruthy()
    await user.click(screen.getByRole("tab", { name: "در حال آماده‌سازی" }))
    await waitFor(() => expect(fetches.gets().at(-1)?.url).toContain("state=editing"))
    await user.click(screen.getByRole("tab", { name: "تأییدشده" }))
    await waitFor(() => expect(fetches.gets().at(-1)?.url).toContain("state=approved"))
  })

  it("announces a refused load in Persian", async () => {
    installFetch(() => respond(401, { code: "operator_mfa_required" }))
    renderList()

    expect((await screen.findByRole("alert")).textContent).toContain("کد ورود دومرحله‌ای")
  })
})

describe("MediaReviewDetail", () => {
  it("shows every width, the source facts and the recorded checklist, with no link to an original", async () => {
    const detail = deferred<FakeResponse>()
    installFetch(() => detail.promise)
    const { container } = renderScreen(<MediaReviewDetail id="media_1" />)

    expect(screen.getByText("در حال بارگذاری تصویر…").getAttribute("role")).toBe("status")
    detail.resolve(respond(200, { media: media() }))

    const previews = await screen.findAllByRole("img", { name: "نمای جلوی بسته" })
    expect(previews.map((image) => image.getAttribute("src"))).toEqual(
      WIDTHS.map((width) => `/admin/catalog-media/media_1/derivatives/mder_webp${width}`),
    )
    expect(screen.getByText("عرض ۳۲۰ پیکسل")).toBeTruthy()
    expect(screen.getByText("عرض ۱۲۸۰ پیکسل")).toBeTruthy()
    expect(screen.getByText("در انتظار بررسی")).toBeTruthy()
    expect(screen.getByText("تولیدکننده")).toBeTruthy()
    expect(screen.getByText("https://maker.example/p.jpg")).toBeTruthy()
    expect(screen.getByText("اجازه‌ی کتبی تولیدکننده برای فروشگاه")).toBeTruthy()
    expect(screen.getAllByText("مطابق")).toHaveLength(4)
    expect(container.querySelector("a[href]")).toBeNull()
    expect(container.querySelector("[dir]")?.getAttribute("dir")).toBe("rtl")
  })

  it("approves only after the reviewer checks and a confirmation, bound to revision and digest", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(200, { media: {} }) : respond(200, { media: media() }),
    )
    const user = userEvent.setup()
    renderScreen(<MediaReviewDetail id="media_1" />)

    const approve = await screen.findByRole("button", { name: "تأیید تصویر" })
    expect(approve).toHaveProperty("disabled", true)
    for (const label of REVIEWER_CHECKS) {
      await user.click(screen.getByRole("checkbox", { name: label }))
    }
    expect(approve).toHaveProperty("disabled", false)

    await user.click(approve)
    const prompt = await screen.findByRole("alertdialog", { name: "این تصویر تأیید شود؟" })
    expect(prompt.getAttribute("dir")).toBe("rtl")
    await user.click(within(prompt).getByRole("button", { name: "بله، تأیید شود" }))

    await waitFor(() => expect(fetches.posts()).toHaveLength(1))
    expect(fetches.posts()[0]).toEqual({
      url: "/admin/catalog-media/media_1/approve",
      method: "POST",
      body: { expectedRevision: 3, expectedMasterDigestSha256: MASTER },
    })
    expect(await screen.findByText("تصویر تأیید شد.")).toBeTruthy()
    await waitFor(() => expect(fetches.gets()).toHaveLength(2))
  })

  it("keeps approval closed while a packaging check failed", async () => {
    installFetch(() =>
      respond(200, {
        media: media({
          packaging_match_checklist: {
            brand: true,
            product_name: true,
            variant_or_size: true,
            packaging_version: false,
            notes: "بسته‌بندی قدیمی",
          },
        }),
      }),
    )
    const user = userEvent.setup()
    renderScreen(<MediaReviewDetail id="media_1" />)

    expect(await screen.findByText("مطابق نیست")).toBeTruthy()
    expect(screen.getByText("بسته‌بندی قدیمی")).toBeTruthy()
    for (const label of REVIEWER_CHECKS) {
      await user.click(screen.getByRole("checkbox", { name: label }))
    }
    expect(screen.getByRole("button", { name: "تأیید تصویر" })).toHaveProperty("disabled", true)
    expect(
      screen.getByText("همه‌ی موارد بسته‌بندی باید مطابق باشند؛ این تصویر را رد کنید."),
    ).toBeTruthy()
  })

  it("rejects with a required reason, bound to revision and digest", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(200, { media: {} }) : respond(200, { media: media() }),
    )
    const user = userEvent.setup()
    renderScreen(<MediaReviewDetail id="media_1" />)

    const reason = await screen.findByRole("textbox", { name: "دلیل رد" })
    await user.click(screen.getByRole("button", { name: "ثبت رد" }))
    expect(reason.getAttribute("aria-invalid")).toBe("true")
    expect(screen.queryByRole("alertdialog")).toBeNull()

    await user.type(reason, "پس‌زمینه سایه دارد")
    await user.click(screen.getByRole("button", { name: "ثبت رد" }))
    await user.click(
      within(await screen.findByRole("alertdialog", { name: "این تصویر رد شود؟" })).getByRole(
        "button",
        { name: "بله، رد شود" },
      ),
    )

    await waitFor(() => expect(fetches.posts()).toHaveLength(1))
    expect(fetches.posts()[0]).toEqual({
      url: "/admin/catalog-media/media_1/reject",
      method: "POST",
      body: {
        expectedRevision: 3,
        expectedMasterDigestSha256: MASTER,
        rejectionReason: "پس‌زمینه سایه دارد",
      },
    })
    expect(await screen.findByText("تصویر رد شد و به آماده‌سازی برگشت.")).toBeTruthy()
  })

  it("sends an edited image for review and shows why it was rejected before", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST"
        ? respond(200, { media: {} })
        : respond(200, {
            media: media({
              state: "editing",
              revision: 4,
              rejection_reason: "پس‌زمینه سایه دارد",
            }),
          }),
    )
    const user = userEvent.setup()
    renderScreen(<MediaReviewDetail id="media_1" />)

    expect(await screen.findByText("پس‌زمینه سایه دارد")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "تأیید تصویر" })).toBeNull()
    await user.click(screen.getByRole("button", { name: "ارسال برای بررسی" }))
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "این تصویر برای بررسی فرستاده شود؟" }),
      ).getByRole("button", { name: "بله، فرستاده شود" }),
    )

    await waitFor(() => expect(fetches.posts()).toHaveLength(1))
    expect(fetches.posts()[0]).toEqual({
      url: "/admin/catalog-media/media_1/submit-review",
      method: "POST",
      body: { expectedRevision: 4, expectedMasterDigestSha256: MASTER },
    })
  })

  it("refuses a stale decision in words and waits for a deliberate reload", async () => {
    const fetches = installFetch((call) =>
      call.method === "POST" ? respond(409) : respond(200, { media: media() }),
    )
    const user = userEvent.setup()
    renderScreen(<MediaReviewDetail id="media_1" />)

    await screen.findByRole("button", { name: "تأیید تصویر" })
    for (const label of REVIEWER_CHECKS) {
      await user.click(screen.getByRole("checkbox", { name: label }))
    }
    await user.click(screen.getByRole("button", { name: "تأیید تصویر" }))
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "بله، تأیید شود",
      }),
    )

    expect((await screen.findByRole("alert")).textContent).toContain(
      "این مورد در این فاصله تغییر کرده است",
    )
    expect(screen.getByRole("button", { name: "تأیید تصویر" })).toHaveProperty("disabled", true)
    expect(screen.getByRole("button", { name: "ثبت رد" })).toHaveProperty("disabled", true)

    const getsBefore = fetches.gets().length
    await user.click(screen.getByRole("button", { name: "بارگذاری دوباره" }))
    await waitFor(() => expect(fetches.gets().length).toBe(getsBefore + 1))
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(screen.getByRole("button", { name: "ثبت رد" })).toHaveProperty("disabled", false)
  })

  it("cannot send a decision twice while one is pending", async () => {
    const decision = deferred<FakeResponse>()
    const fetches = installFetch((call) =>
      call.method === "POST" ? decision.promise : respond(200, { media: media() }),
    )
    const user = userEvent.setup()
    renderScreen(<MediaReviewDetail id="media_1" />)

    const reason = await screen.findByRole("textbox", { name: "دلیل رد" })
    await user.type(reason, "برش ناقص")
    await user.click(screen.getByRole("button", { name: "ثبت رد" }))
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "بله، رد شود" }),
    )

    const pending = await screen.findByRole("button", { name: "در حال ثبت…" })
    expect(pending).toHaveProperty("disabled", true)
    await user.click(pending)
    expect(fetches.posts()).toHaveLength(1)

    decision.resolve(respond(200, { media: {} }))
    expect(await screen.findByText("تصویر رد شد و به آماده‌سازی برگشت.")).toBeTruthy()
  })

  it("offers no decision on an approved image", async () => {
    installFetch(() =>
      respond(200, {
        media: media({ state: "approved", revision: 4, approved_at: "2026-09-21T08:00:00.000Z" }),
      }),
    )
    renderScreen(<MediaReviewDetail id="media_1" />)

    expect(await screen.findByText("تأییدشده")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "تأیید تصویر" })).toBeNull()
    expect(screen.queryByRole("button", { name: "ثبت رد" })).toBeNull()
    expect(screen.queryByRole("button", { name: "ارسال برای بررسی" })).toBeNull()
  })
})
