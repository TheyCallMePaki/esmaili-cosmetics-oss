import {
  OperatorRequestError,
  operatorErrorMessage,
  operatorRequest,
  operatorUpload,
} from "../sdk"

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })

describe("operatorRequest", () => {
  let fetchMock: jest.SpyInstance

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, "fetch")
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it("sends a same-origin session request with no secret or authorization header", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { reviews: [], count: 0 }))

    const result = await operatorRequest("/admin/product-reviews", {
      query: { state: "pending", limit: 20, offset: undefined },
    })

    expect(result).toEqual({ reviews: [], count: 0 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/admin/product-reviews?state=pending&limit=20")
    expect(init).toMatchObject({ method: "GET", credentials: "include" })
    expect(init.body).toBeUndefined()
    const headers = new Headers(init.headers)
    expect(headers.get("authorization")).toBeNull()
    expect(headers.get("x-publishable-api-key")).toBeNull()
  })

  it("posts a JSON body", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { review: { id: "review_1" } }))

    await operatorRequest("/admin/product-reviews/review_1/approve", {
      method: "POST",
      body: { expectedRevision: 0 },
    })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/admin/product-reviews/review_1/approve")
    expect(init.method).toBe("POST")
    expect(new Headers(init.headers).get("content-type")).toBe("application/json")
    expect(JSON.parse(init.body)).toEqual({ expectedRevision: 0 })
  })

  it.each([
    "https://example.com/admin/product-reviews",
    "//example.com/admin/product-reviews",
    "/admin/../auth/session",
    "/store/catalog",
  ])("refuses %s before any request", async (path) => {
    await expect(operatorRequest(path as `/admin/${string}`)).rejects.toThrow(TypeError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    [409, {}, "stale", "این مورد در این فاصله تغییر کرده است"],
    [400, { message: "Product review rejection reason is missing" }, "invalid", "درخواست پذیرفته نشد"],
    [404, {}, "not_found", "پیدا نشد"],
    [401, {}, "signed_out", "دوباره وارد شوید"],
    [401, { code: "operator_mfa_required" }, "mfa_required", "کد ورود دومرحله‌ای"],
    [403, { code: "operator_mfa_not_enrolled" }, "mfa_not_enrolled", "ورود دومرحله‌ای را فعال کنید"],
    [403, { code: "operator_user_required" }, "not_operator", "فقط کاربران مدیریت"],
    [429, {}, "rate_limited", "کمی بعد"],
    [500, { message: "An unknown error occurred." }, "server", "خطای سرور"],
  ])("maps %i to a Persian %s error", async (status, body, kind, message) => {
    fetchMock.mockResolvedValue(jsonResponse(status, body))

    const error = await operatorRequest<never>("/admin/product-reviews").catch(
      (caught: OperatorRequestError) => caught,
    )

    expect(error).toBeInstanceOf(OperatorRequestError)
    expect(error).toMatchObject({ kind, status })
    expect(error.message).toContain(message)
    expect(error.message).not.toMatch(/[A-Za-z]/)
  })

  it("maps a failed connection to a Persian network error", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"))

    const error = await operatorRequest<never>("/admin/product-reviews").catch(
      (caught: OperatorRequestError) => caught,
    )

    expect(error).toMatchObject({ kind: "network", status: null })
    expect(error.message).toContain("اتصال")
  })

  it("lets an abort through unchanged so a cancelled query stays cancelled", async () => {
    const abort = new DOMException("aborted", "AbortError")
    fetchMock.mockRejectedValue(abort)

    await expect(operatorRequest("/admin/product-reviews")).rejects.toBe(abort)
  })

  it("uploads multipart form data and lets the browser set its boundary", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { media: { assetId: "media_1" } }))
    const form = new FormData()
    form.set("metadata", "{}")

    const result = await operatorUpload("/admin/catalog-media", form)

    expect(result).toEqual({ media: { assetId: "media_1" } })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/admin/catalog-media")
    expect(init).toMatchObject({ method: "POST", credentials: "include" })
    expect(init.body).toBe(form)
    expect(new Headers(init.headers).get("content-type")).toBeNull()
  })

  it("maps a refused upload like any other request", async () => {
    fetchMock.mockResolvedValue(jsonResponse(400, { message: "Catalog media source URL must be a valid HTTPS URL" }))

    const error = await operatorUpload("/admin/catalog-media", new FormData()).catch(
      (caught) => caught,
    )

    expect(error).toMatchObject({ kind: "invalid", status: 400 })
  })

  it("treats an unreadable success body as a server error", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 200 }))

    const error = await operatorRequest<never>("/admin/product-reviews").catch(
      (caught: OperatorRequestError) => caught,
    )

    expect(error).toMatchObject({ kind: "server", status: 200 })
  })
})

describe("operatorErrorMessage", () => {
  it("keeps the Persian message of an operator error", () => {
    expect(operatorErrorMessage(new OperatorRequestError("stale", 409))).toContain(
      "تغییر کرده",
    )
  })

  it("never shows a raw English message", () => {
    expect(operatorErrorMessage(new Error("Something broke"))).not.toMatch(/[A-Za-z]/)
  })
})
