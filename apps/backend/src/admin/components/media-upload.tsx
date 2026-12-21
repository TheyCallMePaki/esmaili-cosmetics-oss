import { Button, Checkbox, Container, Heading, Input, Label, RadioGroup, Text, Textarea } from "@medusajs/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react"
import { faNumber } from "../lib/persian"
import { operatorErrorMessage, operatorRequest, operatorUpload } from "../lib/sdk"
import { PURPOSE_LABELS, SOURCE_LABELS, type OperatorMedia } from "./media-review"
import { ErrorAlert, FieldError, LoadingStatus, OperatorPage, textProblem } from "./operator-ui"

// A4 source and permission form: the image arrives with who supplied it and
// why the store may use it, plus the packaging match checklist. The server
// cleans it into derivatives and the asset waits in «در حال آماده‌سازی».

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"]
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
const URL_SOURCES = new Set<OperatorMedia["source_type"]>([
  "manufacturer",
  "authorized_distributor",
])

const PACKAGING_FIELDS = [
  ["brand", "برند"],
  ["productName", "نام محصول"],
  ["variantOrSize", "نوع یا اندازه"],
  ["packagingVersion", "نسخه‌ی بسته‌بندی"],
] as const
type PackagingKey = (typeof PACKAGING_FIELDS)[number][0]

type Problems = Partial<
  Record<
    "product" | "file" | "altText" | "sortOrder" | "sourceUrl" | "storeReference" | "permissionBasis" | "notes",
    string
  >
>

const INVALID_UPLOAD =
  "تصویر یا اطلاعات منبع پذیرفته نشد. فایل تصویر، نشانی منبع و مبنای اجازه را بررسی کنید."

const secureUrlProblem = (value: string) => {
  const problem = textProblem(
    value,
    2_048,
    "نشانی منبع را بنویسید.",
    "نشانی منبع بیش از اندازه طولانی است.",
  )
  if (problem) return problem
  try {
    const url = new URL(value.trim())
    if (url.protocol !== "https:" || url.username || url.password) throw new Error()
    return null
  } catch {
    return "نشانی منبع باید با https:// شروع شود."
  }
}

export const MediaUpload = ({
  onCreated,
  actions,
}: {
  onCreated: (assetId: string) => void
  actions?: ReactNode
}) => {
  const id = useId()
  const inFlight = useRef(false)
  const [search, setSearch] = useState("")
  const [term, setTerm] = useState("")
  const [productId, setProductId] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [purpose, setPurpose] = useState<OperatorMedia["purpose"]>("primary")
  const [altText, setAltText] = useState("")
  const [sortOrder, setSortOrder] = useState("0")
  const [sourceType, setSourceType] = useState<OperatorMedia["source_type"]>("manufacturer")
  const [sourceUrl, setSourceUrl] = useState("")
  const [storeReference, setStoreReference] = useState("")
  const [permissionBasis, setPermissionBasis] = useState("")
  const [packaging, setPackaging] = useState<Record<PackagingKey, boolean>>({
    brand: false,
    productName: false,
    variantOrSize: false,
    packagingVersion: false,
  })
  const [notes, setNotes] = useState("")
  const [problems, setProblems] = useState<Problems>({})
  const [formProblem, setFormProblem] = useState(false)

  const products = useQuery({
    queryKey: ["catalog-operations", "product-search", term],
    enabled: term.length > 0,
    queryFn: ({ signal }) =>
      operatorRequest<{ products: { id: string; title: string }[] }>("/admin/products", {
        query: { q: term, limit: 10, fields: "id,title" },
        signal,
      }),
  })

  const upload = useMutation({
    mutationFn: (form: FormData) =>
      operatorUpload<{ media: { assetId: string } }>("/admin/catalog-media", form),
    onSuccess: (result) => onCreated(result.media.assetId),
  })

  const usesUrl = URL_SOURCES.has(sourceType)

  const validate = (): Problems => {
    const found: Problems = {}
    if (!productId) found.product = "محصول را انتخاب کنید."
    if (!file) found.file = "یک فایل تصویر انتخاب کنید."
    else if (!ACCEPTED_TYPES.includes(file.type)) {
      found.file = "فقط عکس‌های جی‌پِگ، پی‌ان‌جی یا وب‌پی پذیرفته می‌شوند."
    } else if (file.size > MAX_UPLOAD_BYTES) {
      found.file = `حجم فایل بیشتر از ${faNumber(12)} مگابایت است.`
    }
    const alt = textProblem(
      altText,
      500,
      "متن جایگزین را بنویسید.",
      `متن جایگزین حداکثر ${faNumber(500)} نویسه است.`,
    )
    if (alt) found.altText = alt
    if (!/^\d+$/u.test(sortOrder) || !Number.isSafeInteger(Number(sortOrder))) {
      found.sortOrder = "ترتیب باید عدد صحیح صفر یا بیشتر باشد."
    }
    if (usesUrl) {
      const problem = secureUrlProblem(sourceUrl)
      if (problem) found.sourceUrl = problem
    } else {
      const problem = textProblem(
        storeReference,
        512,
        "شناسه‌ی عکس را بنویسید.",
        `شناسه‌ی عکس حداکثر ${faNumber(512)} نویسه است.`,
      )
      if (problem) found.storeReference = problem
    }
    const permission = textProblem(
      permissionBasis,
      1_000,
      "مبنای اجازه را بنویسید.",
      `مبنای اجازه حداکثر ${faNumber(1_000)} نویسه است.`,
    )
    if (permission) found.permissionBasis = permission
    if (notes.trim().length > 1_000) {
      found.notes = `یادداشت حداکثر ${faNumber(1_000)} نویسه است.`
    }
    return found
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (inFlight.current) return
    const found = validate()
    setProblems(found)
    setFormProblem(Object.keys(found).length > 0)
    if (Object.keys(found).length > 0) return

    const form = new FormData()
    form.set(
      "metadata",
      JSON.stringify({
        productId,
        productVariantId: null,
        purpose,
        altText: altText.trim(),
        sortOrder: Number(sortOrder),
        sourceType,
        sourceUrl: usesUrl ? sourceUrl.trim() : null,
        storeOwnedReference: usesUrl ? null : storeReference.trim(),
        permissionBasis: permissionBasis.trim(),
        packagingMatchChecklist: {
          ...packaging,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      }),
    )
    form.set("file", file!)
    inFlight.current = true
    upload.mutate(form, {
      onSettled: () => {
        inFlight.current = false
      },
    })
  }

  const runSearch = () => {
    const next = search.trim()
    if (next) setTerm(next)
  }

  const field = (name: keyof Problems) => ({
    "aria-invalid": problems[name] ? true : undefined,
    "aria-describedby": problems[name] ? `${id}-${name}-error` : undefined,
  })

  const uploadError = upload.isError
    ? (upload.error as { kind?: string }).kind === "invalid"
      ? INVALID_UPLOAD
      : operatorErrorMessage(upload.error)
    : null

  return (
    <OperatorPage
      title="افزودن تصویر"
      description="تصویر همراه با منبع، مبنای اجازه و تطبیق بسته‌بندی ثبت می‌شود. نسخه‌ی اصلی خصوصی می‌ماند و فقط نسخه‌های تأییدشده در فروشگاه دیده می‌شوند."
      actions={actions}
    >
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-y-3">
        {formProblem ? (
          <ErrorAlert>چند مورد نیاز به اصلاح دارد. موارد مشخص‌شده را بررسی کنید.</ErrorAlert>
        ) : null}
        {uploadError ? <ErrorAlert>{uploadError}</ErrorAlert> : null}

        <Container className="flex flex-col gap-y-3 px-6 py-4">
          <Heading level="h2">محصول</Heading>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-y-1">
              <Label htmlFor={`${id}-search`} size="small" weight="plus">
                جستجوی محصول
              </Label>
              <Input
                id={`${id}-search`}
                type="text"
                role="searchbox"
                enterKeyHint="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    runSearch()
                  }
                }}
              />
            </div>
            <Button type="button" size="small" variant="secondary" onClick={runSearch}>
              جستجو
            </Button>
          </div>
          {term && products.isFetching ? <LoadingStatus>در حال جستجو…</LoadingStatus> : null}
          {products.isError ? <ErrorAlert>{operatorErrorMessage(products.error)}</ErrorAlert> : null}
          {products.data && products.data.products.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle">
              محصولی با این نام پیدا نشد.
            </Text>
          ) : null}
          {products.data && products.data.products.length > 0 ? (
            <RadioGroup
              dir="rtl"
              value={productId}
              onValueChange={setProductId}
              aria-label="محصول"
              aria-invalid={problems.product ? true : undefined}
              aria-describedby={problems.product ? `${id}-product-error` : undefined}
            >
              {products.data.products.map((product) => (
                <div key={product.id} className="flex items-center gap-x-2">
                  <RadioGroup.Item id={`${id}-product-${product.id}`} value={product.id} />
                  <Label htmlFor={`${id}-product-${product.id}`} size="small">
                    {product.title}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          ) : null}
          <FieldError id={`${id}-product-error`} message={problems.product ?? null} />
        </Container>

        <Container className="flex flex-col gap-y-3 px-6 py-4">
          <Heading level="h2">تصویر</Heading>
          <div className="flex flex-col gap-y-1">
            <Label htmlFor={`${id}-file`} size="small" weight="plus">
              فایل تصویر
            </Label>
            {/* The native picker labels itself in the browser's language, so
                it stays reachable but invisible behind a Persian control. */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={`${id}-file`}
                type="file"
                accept={ACCEPTED_TYPES.join(",")}
                className="peer sr-only"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                {...field("file")}
              />
              <Button
                asChild
                size="small"
                variant="secondary"
                className="peer-focus-visible:shadow-borders-focus cursor-pointer"
              >
                <label htmlFor={`${id}-file`} aria-hidden="true">
                  انتخاب فایل
                </label>
              </Button>
              <Text size="small" className="text-ui-fg-subtle break-all" aria-live="polite">
                {file ? file.name : "فایلی انتخاب نشده"}
              </Text>
            </div>
            <FieldError id={`${id}-file-error`} message={problems.file ?? null} />
          </div>
          <fieldset className="flex flex-col gap-y-2">
            <Text asChild size="small" weight="plus">
              <legend>نوع تصویر</legend>
            </Text>
            <RadioGroup
              dir="rtl"
              value={purpose}
              onValueChange={(value) => setPurpose(value as OperatorMedia["purpose"])}
            >
              {Object.entries(PURPOSE_LABELS).map(([value, label]) => (
                <div key={value} className="flex items-center gap-x-2">
                  <RadioGroup.Item id={`${id}-purpose-${value}`} value={value} />
                  <Label htmlFor={`${id}-purpose-${value}`} size="small">
                    {label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
          <div className="flex flex-col gap-y-1">
            <Label htmlFor={`${id}-alt`} size="small" weight="plus">
              متن جایگزین
            </Label>
            <Input
              id={`${id}-alt`}
              value={altText}
              onChange={(event) => setAltText(event.target.value)}
              {...field("altText")}
            />
            <FieldError id={`${id}-altText-error`} message={problems.altText ?? null} />
          </div>
          <div className="flex flex-col gap-y-1">
            <Label htmlFor={`${id}-sort`} size="small" weight="plus">
              ترتیب نمایش
            </Label>
            <Input
              id={`${id}-sort`}
              type="number"
              min={0}
              step={1}
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              {...field("sortOrder")}
            />
            <FieldError id={`${id}-sortOrder-error`} message={problems.sortOrder ?? null} />
          </div>
        </Container>

        <Container className="flex flex-col gap-y-3 px-6 py-4">
          <Heading level="h2">منبع و اجازه</Heading>
          <fieldset className="flex flex-col gap-y-2">
            <Text asChild size="small" weight="plus">
              <legend>نوع منبع</legend>
            </Text>
            <RadioGroup
              dir="rtl"
              value={sourceType}
              onValueChange={(value) => setSourceType(value as OperatorMedia["source_type"])}
            >
              {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                <div key={value} className="flex items-center gap-x-2">
                  <RadioGroup.Item id={`${id}-source-${value}`} value={value} />
                  <Label htmlFor={`${id}-source-${value}`} size="small">
                    {label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
          {usesUrl ? (
            <div className="flex flex-col gap-y-1">
              <Label htmlFor={`${id}-url`} size="small" weight="plus">
                نشانی منبع
              </Label>
              <Input
                id={`${id}-url`}
                type="url"
                dir="ltr"
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                {...field("sourceUrl")}
              />
              <FieldError id={`${id}-sourceUrl-error`} message={problems.sourceUrl ?? null} />
            </div>
          ) : (
            <div className="flex flex-col gap-y-1">
              <Label htmlFor={`${id}-reference`} size="small" weight="plus">
                شناسه‌ی عکس در فروشگاه
              </Label>
              <Input
                id={`${id}-reference`}
                dir="ltr"
                value={storeReference}
                onChange={(event) => setStoreReference(event.target.value)}
                {...field("storeReference")}
              />
              <FieldError
                id={`${id}-storeReference-error`}
                message={problems.storeReference ?? null}
              />
            </div>
          )}
          <div className="flex flex-col gap-y-1">
            <Label htmlFor={`${id}-permission`} size="small" weight="plus">
              مبنای اجازه‌ی استفاده
            </Label>
            <Textarea
              id={`${id}-permission`}
              value={permissionBasis}
              onChange={(event) => setPermissionBasis(event.target.value)}
              {...field("permissionBasis")}
            />
            <FieldError
              id={`${id}-permissionBasis-error`}
              message={problems.permissionBasis ?? null}
            />
          </div>
        </Container>

        <Container className="flex flex-col gap-y-3 px-6 py-4">
          <Heading level="h2">تطبیق بسته‌بندی</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            هر موردی که با کالای موجود در فروشگاه یکی است علامت بزنید. تصویری که همه‌ی موارد آن
            مطابق نباشد تأیید نمی‌شود.
          </Text>
          {PACKAGING_FIELDS.map(([key, label]) => (
            <div key={key} className="flex items-center gap-x-2">
              <Checkbox
                id={`${id}-packaging-${key}`}
                checked={packaging[key]}
                onCheckedChange={(checked) =>
                  setPackaging((current) => ({ ...current, [key]: checked === true }))
                }
              />
              <Label htmlFor={`${id}-packaging-${key}`} size="small">
                {label}
              </Label>
            </div>
          ))}
          <div className="flex flex-col gap-y-1">
            <Label htmlFor={`${id}-notes`} size="small" weight="plus">
              یادداشت (اختیاری)
            </Label>
            <Textarea
              id={`${id}-notes`}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              {...field("notes")}
            />
            <FieldError id={`${id}-notes-error`} message={problems.notes ?? null} />
          </div>
        </Container>

        <div>
          <Button type="submit" size="small" disabled={upload.isPending}>
            {upload.isPending ? "در حال بارگذاری…" : "بارگذاری و آماده‌سازی"}
          </Button>
        </div>
      </form>
    </OperatorPage>
  )
}
