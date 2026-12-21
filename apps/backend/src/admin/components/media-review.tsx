import { Badge, Button, Checkbox, Container, Heading, Hint, Label, Table, Text, Textarea } from "@medusajs/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type ReactNode, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { faDateTime, faDigits, faNumber } from "../lib/persian"
import { OperatorRequestError, operatorErrorMessage, operatorRequest } from "../lib/sdk"
import {
  ConfirmButton,
  ErrorAlert,
  FieldError,
  LoadingStatus,
  OperatorPage,
  OutcomeStatus,
  Pager,
  StateTabs,
  textProblem,
} from "./operator-ui"

// A4: media review. Previews come only from the operator-only derivative
// route; no original or master is ever linked. Every decision is bound to
// the revision and master digest the reviewer is looking at.

type MediaState = "missing" | "source_recorded" | "editing" | "review" | "approved"
type ListState = Extract<MediaState, "editing" | "review" | "approved">

export type OperatorMedia = {
  id: string
  product: { id: string; title: string } | null
  purpose: "primary" | "gallery" | "texture" | "scale"
  alt_text: string
  state: MediaState
  revision: number
  master_digest_sha256: string | null
  source_type: "manufacturer" | "authorized_distributor" | "packaging" | "store_owned"
  source_url: string | null
  store_owned_reference: string | null
  permission_basis: string
  packaging_match_checklist: {
    brand: boolean
    product_name: boolean
    variant_or_size: boolean
    packaging_version: boolean
    notes: string | null
  }
  source_recorded_at: string | null
  review_submitted_at: string | null
  rejection_reason: string | null
  approved_at: string | null
  created_at: string | null
  derivatives: { id: string; format: "avif" | "webp"; width: number; height: number }[]
}

export const PURPOSE_LABELS: Record<OperatorMedia["purpose"], string> = {
  primary: "تصویر اصلی",
  gallery: "گالری",
  texture: "نمای بافت",
  scale: "نمای اندازه",
}

export const SOURCE_LABELS: Record<OperatorMedia["source_type"], string> = {
  manufacturer: "تولیدکننده",
  authorized_distributor: "نماینده‌ی رسمی",
  packaging: "عکس بسته‌بندی",
  store_owned: "عکس فروشگاه",
}

const STATE_LABELS: Record<MediaState, string> = {
  missing: "بدون تصویر",
  source_recorded: "در حال پردازش",
  editing: "در حال آماده‌سازی",
  review: "در انتظار بررسی",
  approved: "تأییدشده",
}

const STATE_COLORS: Record<MediaState, "grey" | "orange" | "blue" | "green"> = {
  missing: "grey",
  source_recorded: "grey",
  editing: "blue",
  review: "orange",
  approved: "green",
}

const LIST_TABS: { value: ListState; label: string }[] = [
  { value: "review", label: STATE_LABELS.review },
  { value: "editing", label: STATE_LABELS.editing },
  { value: "approved", label: STATE_LABELS.approved },
]

const PACKAGING_CHECKS = [
  ["brand", "برند"],
  ["product_name", "نام محصول"],
  ["variant_or_size", "نوع یا اندازه"],
  ["packaging_version", "نسخه‌ی بسته‌بندی"],
] as const

const REVIEWER_CHECKS = [
  ["unaltered", "بسته‌بندی دست‌نخورده است و چیزی روی آن ویرایش نشده"],
  ["background", "پس‌زمینه یکدست و تمیز است"],
  ["crop", "برش کامل است و بخشی از محصول بیرون نمانده"],
] as const

const PAGE_SIZE = 20
const REJECTION_MAX = 1_000
const MEDIA_KEY = ["catalog-operations", "catalog-media"] as const

export const mediaPreviewPath = (assetId: string, derivativeId: string) =>
  `/admin/catalog-media/${encodeURIComponent(assetId)}/derivatives/${encodeURIComponent(derivativeId)}`

// One WebP preview per width: the reviewer judges crop and background, which
// the AVIF twin of each width shares.
const webpPreviews = (media: OperatorMedia) =>
  media.derivatives.filter((derivative) => derivative.format === "webp")

const productTitle = (media: OperatorMedia) => media.product?.title ?? "محصول حذف‌شده"

const StateBadge = ({ state }: { state: MediaState }) => (
  <Badge size="2xsmall" color={STATE_COLORS[state]}>
    {STATE_LABELS[state]}
  </Badge>
)

export const MediaReviewList = () => {
  const [state, setState] = useState<ListState>("review")
  const [page, setPage] = useState(0)

  const media = useQuery({
    queryKey: [...MEDIA_KEY, "list", state, page],
    queryFn: ({ signal }) =>
      operatorRequest<{ media: OperatorMedia[]; count: number }>("/admin/catalog-media", {
        query: { state, limit: PAGE_SIZE, offset: page * PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  })
  const pages = Math.max(1, Math.ceil((media.data?.count ?? 0) / PAGE_SIZE))

  return (
    <OperatorPage
      title="بررسی تصویرها"
      description="هر تصویر پیش از نمایش در فروشگاه از نظر منبع، اجازه، بسته‌بندی، پس‌زمینه و برش بررسی می‌شود. هر تصمیم با نام شما در سابقه ثبت می‌شود."
      actions={
        <Button asChild size="small" variant="secondary">
          <Link to="/catalog-operations/media/new">افزودن تصویر</Link>
        </Button>
      }
    >
      <Container className="p-0">
        <StateTabs
          value={state}
          options={LIST_TABS}
          onChange={(value) => {
            setState(value)
            setPage(0)
          }}
        >
          {media.isPending ? (
            <LoadingStatus>در حال بارگذاری تصویرها…</LoadingStatus>
          ) : media.isError ? (
            <div className="px-6 py-4">
              <ErrorAlert>{operatorErrorMessage(media.error)}</ErrorAlert>
            </div>
          ) : media.data.media.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              تصویری در این فهرست نیست.
            </Text>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table className="whitespace-nowrap">
                  <Table.Header>
                    <Table.Row>
                      <Table.HeaderCell>پیش‌نمایش</Table.HeaderCell>
                      <Table.HeaderCell>محصول</Table.HeaderCell>
                      <Table.HeaderCell>نوع تصویر</Table.HeaderCell>
                      <Table.HeaderCell>منبع</Table.HeaderCell>
                      <Table.HeaderCell>تاریخ ثبت</Table.HeaderCell>
                      <Table.HeaderCell>
                        <span className="sr-only">بررسی</span>
                      </Table.HeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {media.data.media.map((item) => {
                      const thumbnail = webpPreviews(item)[0]
                      return (
                        <Table.Row key={item.id}>
                          <Table.Cell>
                            {thumbnail ? (
                              <img
                                src={mediaPreviewPath(item.id, thumbnail.id)}
                                alt={item.alt_text}
                                width={48}
                                height={48}
                                loading="lazy"
                                className="bg-ui-bg-subtle size-12 rounded object-contain"
                              />
                            ) : (
                              "—"
                            )}
                          </Table.Cell>
                          <Table.Cell>{productTitle(item)}</Table.Cell>
                          <Table.Cell>{PURPOSE_LABELS[item.purpose]}</Table.Cell>
                          <Table.Cell>{SOURCE_LABELS[item.source_type]}</Table.Cell>
                          <Table.Cell>{faDateTime(item.created_at)}</Table.Cell>
                          <Table.Cell className="text-end">
                            <Button asChild size="small" variant="secondary">
                              <Link
                                to={`/catalog-operations/media/${encodeURIComponent(item.id)}`}
                                aria-label={`بررسی تصویر ${productTitle(item)}`}
                              >
                                بررسی
                              </Link>
                            </Button>
                          </Table.Cell>
                        </Table.Row>
                      )
                    })}
                  </Table.Body>
                </Table>
              </div>
              <Pager page={page} pages={pages} onChange={setPage} />
            </>
          )}
        </StateTabs>
      </Container>
    </OperatorPage>
  )
}

type MediaAction =
  | { kind: "submit" }
  | { kind: "approve" }
  | { kind: "reject"; reason: string }

const SUCCESS_MESSAGES: Record<MediaAction["kind"], string> = {
  submit: "تصویر برای بررسی فرستاده شد.",
  approve: "تصویر تأیید شد.",
  reject: "تصویر رد شد و به آماده‌سازی برگشت.",
}

const actionRequest = (media: OperatorMedia, action: MediaAction) => {
  const base = `/admin/catalog-media/${encodeURIComponent(media.id)}` as const
  const expectation = {
    expectedRevision: media.revision,
    expectedMasterDigestSha256: media.master_digest_sha256,
  }
  switch (action.kind) {
    case "submit":
      return operatorRequest(`${base}/submit-review`, { method: "POST", body: expectation })
    case "approve":
      return operatorRequest(`${base}/approve`, { method: "POST", body: expectation })
    case "reject":
      return operatorRequest(`${base}/reject`, {
        method: "POST",
        body: { ...expectation, rejectionReason: action.reason },
      })
  }
}

const Fact = ({ term, children }: { term: string; children: ReactNode }) => (
  <>
    <Text asChild size="small" className="text-ui-fg-subtle">
      <dt>{term}</dt>
    </Text>
    <Text asChild size="small">
      <dd>{children}</dd>
    </Text>
  </>
)

export const MediaReviewDetail = ({ id, actions }: { id: string; actions?: ReactNode }) => {
  const queryClient = useQueryClient()
  const inFlight = useRef(false)
  const [outcome, setOutcome] = useState<string | null>(null)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState("")
  const [reasonError, setReasonError] = useState<string | null>(null)
  const fieldId = useId()

  const detail = useQuery({
    queryKey: [...MEDIA_KEY, "detail", id],
    queryFn: ({ signal }) =>
      operatorRequest<{ media: OperatorMedia }>(
        `/admin/catalog-media/${encodeURIComponent(id)}`,
        { signal },
      ),
  })

  const mutation = useMutation({
    mutationFn: (action: MediaAction) => actionRequest(detail.data!.media, action),
    onSuccess: (_result, action) => {
      setOutcome(SUCCESS_MESSAGES[action.kind])
      setChecks({})
      setReason("")
      return queryClient.invalidateQueries({ queryKey: MEDIA_KEY })
    },
  })

  const submit = (action: MediaAction) => {
    if (inFlight.current || !detail.data) return
    inFlight.current = true
    setOutcome(null)
    mutation.mutate(action, {
      onSettled: () => {
        inFlight.current = false
      },
    })
  }

  if (detail.isPending) {
    return (
      <OperatorPage title="بررسی تصویر" description="" actions={actions}>
        <LoadingStatus>در حال بارگذاری تصویر…</LoadingStatus>
      </OperatorPage>
    )
  }
  if (detail.isError) {
    return (
      <OperatorPage title="بررسی تصویر" description="" actions={actions}>
        <ErrorAlert>{operatorErrorMessage(detail.error)}</ErrorAlert>
      </OperatorPage>
    )
  }

  const media = detail.data.media
  // After a stale refusal the page shows an outdated revision: no decision
  // until the reviewer reloads and looks again.
  const stale = mutation.error instanceof OperatorRequestError && mutation.error.kind === "stale"
  const busy = mutation.isPending || stale
  const pendingKind = mutation.isPending ? mutation.variables?.kind : undefined
  const checklist = media.packaging_match_checklist
  const packagingMatches = PACKAGING_CHECKS.every(([key]) => checklist[key])
  const reviewerChecked = REVIEWER_CHECKS.every(([key]) => checks[key])

  return (
    <OperatorPage
      title={`تصویر ${productTitle(media)}`}
      description={`${PURPOSE_LABELS[media.purpose]} · نسخه‌ی ${faDigits(media.revision)}`}
      actions={actions}
    >
      <OutcomeStatus message={outcome} />
      {mutation.isError ? (
        <ErrorAlert
          action={
            stale ? (
              <Button
                type="button"
                size="small"
                variant="secondary"
                onClick={() => {
                  mutation.reset()
                  void detail.refetch()
                }}
              >
                بارگذاری دوباره
              </Button>
            ) : undefined
          }
        >
          {operatorErrorMessage(mutation.error)}
        </ErrorAlert>
      ) : null}

      <Container className="flex flex-col gap-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <StateBadge state={media.state} />
          <Text size="small" className="text-ui-fg-subtle">
            {`متن جایگزین: ${media.alt_text}`}
          </Text>
        </div>
        <Heading level="h2">پیش‌نمایش اندازه‌ها</Heading>
        <div className="flex flex-wrap items-end gap-4">
          {webpPreviews(media).map((derivative) => (
            <figure key={derivative.id} className="flex max-w-full flex-col gap-y-1">
              <img
                src={mediaPreviewPath(media.id, derivative.id)}
                alt={media.alt_text}
                width={derivative.width}
                height={derivative.height}
                loading="lazy"
                className="bg-ui-bg-subtle h-auto max-h-80 w-auto max-w-full rounded border object-contain"
              />
              <Text asChild size="xsmall" className="text-ui-fg-subtle">
                <figcaption>{`عرض ${faDigits(derivative.width)} پیکسل`}</figcaption>
              </Text>
            </figure>
          ))}
        </div>
      </Container>

      <Container className="flex flex-col gap-y-3 px-6 py-4">
        <Heading level="h2">منبع و اجازه</Heading>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <Fact term="نوع منبع">{SOURCE_LABELS[media.source_type]}</Fact>
          {media.source_url ? (
            <Fact term="نشانی منبع">
              <span dir="ltr" className="break-all">
                {media.source_url}
              </span>
            </Fact>
          ) : null}
          {media.store_owned_reference ? (
            <Fact term="شناسه‌ی عکس در فروشگاه">
              <span dir="ltr">{media.store_owned_reference}</span>
            </Fact>
          ) : null}
          <Fact term="مبنای اجازه‌ی استفاده">{media.permission_basis}</Fact>
          <Fact term="ثبت منبع">{faDateTime(media.source_recorded_at)}</Fact>
        </dl>
      </Container>

      <Container className="flex flex-col gap-y-3 px-6 py-4">
        <Heading level="h2">تطبیق بسته‌بندی</Heading>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {PACKAGING_CHECKS.map(([key, label]) => (
            <Fact key={key} term={label}>
              <Badge size="2xsmall" color={checklist[key] ? "green" : "red"}>
                {checklist[key] ? "مطابق" : "مطابق نیست"}
              </Badge>
            </Fact>
          ))}
          {checklist.notes ? <Fact term="یادداشت">{checklist.notes}</Fact> : null}
        </dl>
      </Container>

      {media.state === "editing" ? (
        <Container className="flex flex-col items-start gap-y-3 px-6 py-4">
          <Heading level="h2">ارسال برای بررسی</Heading>
          {media.rejection_reason ? (
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">
                دلیل رد قبلی
              </Text>
              <Text size="small">{media.rejection_reason}</Text>
            </div>
          ) : null}
          <ConfirmButton
            label="ارسال برای بررسی"
            pending={pendingKind === "submit"}
            disabled={busy}
            title="این تصویر برای بررسی فرستاده شود؟"
            description="بررسی‌کننده منبع، بسته‌بندی، پس‌زمینه و برش را پیش از نمایش در فروشگاه بررسی می‌کند."
            confirmLabel="بله، فرستاده شود"
            onConfirm={() => submit({ kind: "submit" })}
          />
        </Container>
      ) : null}

      {media.state === "review" ? (
        <Container className="flex flex-col gap-y-4 px-6 py-4">
          <Heading level="h2">تصمیم بررسی</Heading>
          <fieldset className="flex flex-col gap-y-2">
            <Text asChild size="small" weight="plus">
              <legend>پیش از تأیید هر سه مورد را در همه‌ی اندازه‌ها ببینید</legend>
            </Text>
            {REVIEWER_CHECKS.map(([key, label]) => (
              <div key={key} className="flex items-center gap-x-2">
                <Checkbox
                  id={`${fieldId}-${key}`}
                  checked={checks[key] === true}
                  disabled={busy}
                  onCheckedChange={(checked) =>
                    setChecks((current) => ({ ...current, [key]: checked === true }))
                  }
                />
                <Label htmlFor={`${fieldId}-${key}`} size="small">
                  {label}
                </Label>
              </div>
            ))}
          </fieldset>
          {packagingMatches ? null : (
            <Hint variant="error">
              همه‌ی موارد بسته‌بندی باید مطابق باشند؛ این تصویر را رد کنید.
            </Hint>
          )}
          <div>
            <ConfirmButton
              label="تأیید تصویر"
              pending={pendingKind === "approve"}
              disabled={busy || !packagingMatches || !reviewerChecked}
              title="این تصویر تأیید شود؟"
              description="پس از تأیید، این تصویر در همه‌ی اندازه‌ها در صفحه‌ی محصول نمایش داده می‌شود."
              confirmLabel="بله، تأیید شود"
              onConfirm={() => submit({ kind: "approve" })}
            />
          </div>
          <div className="flex flex-col gap-y-2">
            <Label htmlFor={`${fieldId}-reason`} size="small" weight="plus">
              دلیل رد
            </Label>
            <Textarea
              id={`${fieldId}-reason`}
              value={reason}
              disabled={busy}
              onChange={(event) => {
                setReason(event.target.value)
                setReasonError(null)
              }}
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? `${fieldId}-reason-error` : undefined}
            />
            <FieldError id={`${fieldId}-reason-error`} message={reasonError} />
            <div>
              <ConfirmButton
                label="ثبت رد"
                danger
                pending={pendingKind === "reject"}
                disabled={busy}
                title="این تصویر رد شود؟"
                description="تصویر به آماده‌سازی برمی‌گردد و دلیل رد در سابقه ثبت می‌شود."
                confirmLabel="بله، رد شود"
                check={() => {
                  const problem = textProblem(
                    reason,
                    REJECTION_MAX,
                    "دلیل رد را بنویسید.",
                    `دلیل رد حداکثر ${faNumber(REJECTION_MAX)} نویسه است.`,
                  )
                  setReasonError(problem)
                  return problem === null
                }}
                onConfirm={() => submit({ kind: "reject", reason: reason.trim() })}
              />
            </div>
          </div>
        </Container>
      ) : null}

      {media.state === "approved" ? (
        <Container className="px-6 py-4">
          <Text size="small">
            {`این تصویر در ${faDateTime(media.approved_at)} تأیید شده است و در صفحه‌ی محصول نمایش داده می‌شود.`}
          </Text>
        </Container>
      ) : null}
    </OperatorPage>
  )
}
