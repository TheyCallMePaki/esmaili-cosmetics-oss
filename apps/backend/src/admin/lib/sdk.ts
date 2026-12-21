// Session-authenticated requests from the operator screens to our /admin
// routes. The admin is served by the backend, so paths stay relative and the
// browser's session cookie authenticates them: no key, token or secret lives
// in frontend code. Every failure becomes one Persian message.

export type OperatorErrorKind =
  | "signed_out"
  | "mfa_required"
  | "mfa_not_enrolled"
  | "not_operator"
  | "stale"
  | "invalid"
  | "not_found"
  | "rate_limited"
  | "server"
  | "network"

export const OPERATOR_ERROR_MESSAGES: Record<OperatorErrorKind, string> = {
  signed_out: "نشست شما پایان یافته است. دوباره وارد شوید.",
  mfa_required:
    "این نشست با کد ورود دومرحله‌ای تأیید نشده است. خارج شوید و دوباره با کد وارد شوید.",
  mfa_not_enrolled:
    "برای این بخش ابتدا در نمایه‌ی خود ورود دومرحله‌ای را فعال کنید.",
  not_operator: "فقط کاربران مدیریت به این بخش دسترسی دارند.",
  stale:
    "این مورد در این فاصله تغییر کرده است. فهرست را تازه کنید و دوباره بررسی کنید.",
  invalid: "درخواست پذیرفته نشد. ورودی‌ها را بررسی کنید.",
  not_found: "این مورد پیدا نشد؛ شاید حذف شده باشد.",
  rate_limited: "درخواست‌ها زیاد شده است. کمی بعد دوباره تلاش کنید.",
  server: "خطای سرور رخ داد. کمی بعد دوباره تلاش کنید.",
  network: "اتصال به سرور برقرار نشد. اتصال را بررسی کنید و دوباره تلاش کنید.",
}

export class OperatorRequestError extends Error {
  readonly kind: OperatorErrorKind
  readonly status: number | null

  constructor(kind: OperatorErrorKind, status: number | null) {
    super(OPERATOR_ERROR_MESSAGES[kind])
    this.name = "OperatorRequestError"
    this.kind = kind
    this.status = status
  }
}

const errorKind = (status: number, code: unknown): OperatorErrorKind => {
  if (status === 401) {
    return code === "operator_mfa_required" ? "mfa_required" : "signed_out"
  }
  if (status === 403) {
    return code === "operator_mfa_not_enrolled" ? "mfa_not_enrolled" : "not_operator"
  }
  if (status === 409) return "stale"
  if (status === 404) return "not_found"
  if (status === 429) return "rate_limited"
  if (status >= 400 && status < 500) return "invalid"
  return "server"
}

export const operatorErrorMessage = (error: unknown) =>
  error instanceof OperatorRequestError
    ? error.message
    : OPERATOR_ERROR_MESSAGES.server

// Only our own admin routes: no scheme, no host, no dot segments.
const OPERATOR_PATH = /^\/admin(?:\/[A-Za-z0-9_-]+)+$/u

type OperatorRequestOptions = {
  method?: "GET" | "POST"
  query?: Record<string, string | number | undefined>
  body?: Record<string, unknown>
  signal?: AbortSignal
}

const assertOperatorPath = (path: string) => {
  if (!OPERATOR_PATH.test(path)) {
    throw new TypeError("Operator requests only reach relative /admin routes")
  }
}

const send = async <T>(url: string, init: RequestInit): Promise<T> => {
  let response: Response
  try {
    response = await fetch(url, { ...init, credentials: "include", redirect: "error" })
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") throw error
    throw new OperatorRequestError("network", null)
  }

  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const code = (payload as { code?: unknown } | undefined)?.code
    throw new OperatorRequestError(errorKind(response.status, code), response.status)
  }
  if (payload === undefined) {
    throw new OperatorRequestError("server", response.status)
  }
  return payload as T
}

export const operatorRequest = async <T>(
  path: `/admin/${string}`,
  { method = "GET", query, body, signal }: OperatorRequestOptions = {},
): Promise<T> => {
  assertOperatorPath(path)
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) search.set(key, String(value))
  }
  const queryString = search.toString()
  return send<T>(queryString ? `${path}?${queryString}` : path, {
    method,
    headers:
      body === undefined
        ? { accept: "application/json" }
        : { accept: "application/json", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
}

// Multipart upload: the browser sets the content type and its boundary.
export const operatorUpload = async <T>(
  path: `/admin/${string}`,
  form: FormData,
): Promise<T> => {
  assertOperatorPath(path)
  return send<T>(path, {
    method: "POST",
    headers: { accept: "application/json" },
    body: form,
  })
}
