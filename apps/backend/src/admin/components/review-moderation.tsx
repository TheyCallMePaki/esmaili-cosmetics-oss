import { Badge, Button, Container, Label, Table, Text, Textarea } from "@medusajs/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useId, useRef, useState } from "react"
import { faDateTime, faNumber } from "../lib/persian"
import { OperatorRequestError, operatorErrorMessage, operatorRequest } from "../lib/sdk"
import {
  ConfirmButton,
  ErrorAlert,
  FieldError,
  LoadingStatus,
  OperatorDrawer,
  OperatorPage,
  OutcomeStatus,
  Pager,
  StateTabs,
  textProblem,
} from "./operator-ui"

// A5: the moderation queue from GET /admin/product-reviews, oldest first.
// Approve, reject with a reason, and at most one official reply, each bound
// to the review revision the moderator saw.

type ReviewState = "pending" | "approved" | "rejected"

export type OperatorReview = {
  id: string
  display_name: string
  text: string
  state: ReviewState
  verification: "unverified" | "verified_purchase"
  submitted_at: string
  revision: number
  moderated_at: string | null
  rejection_reason: string | null
  replies: { id: string; text: string; replied_at: string }[] | null
  product: { id: string; title: string } | null
}

const PAGE_SIZE = 20
const REJECTION_MAX = 1_000
const REPLY_MAX = 2_000

const STATE_TABS: { value: ReviewState; label: string }[] = [
  { value: "pending", label: "در انتظار" },
  { value: "approved", label: "پذیرفته‌شده" },
  { value: "rejected", label: "ردشده" },
]

// Never let an unverified review read as verified: both states are words.
const VERIFICATION_LABELS = {
  verified_purchase: "خرید تأییدشده",
  unverified: "خرید تأییدنشده",
} as const

const productTitle = (review: OperatorReview) => review.product?.title ?? "محصول حذف‌شده"

const REVIEWS_KEY = ["catalog-operations", "product-reviews"] as const

export const ReviewModeration = () => {
  const [state, setState] = useState<ReviewState>("pending")
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<OperatorReview | null>(null)
  const [outcome, setOutcome] = useState<string | null>(null)

  const reviews = useQuery({
    queryKey: [...REVIEWS_KEY, state, page],
    queryFn: ({ signal }) =>
      operatorRequest<{ reviews: OperatorReview[]; count: number }>(
        "/admin/product-reviews",
        { query: { state, limit: PAGE_SIZE, offset: page * PAGE_SIZE }, signal },
      ),
    placeholderData: keepPreviousData,
  })

  const pages = Math.max(1, Math.ceil((reviews.data?.count ?? 0) / PAGE_SIZE))

  return (
    <OperatorPage
      title="بررسی دیدگاه‌ها"
      description="دیدگاه‌ها از قدیمی‌ترین نمایش داده می‌شوند. هر تصمیم و پاسخ با نام شما در سابقه ثبت می‌شود."
    >
      <OutcomeStatus message={outcome} />
      <Container className="p-0">
        <StateTabs
          value={state}
          options={STATE_TABS}
          onChange={(value) => {
            setState(value)
            setPage(0)
            setOutcome(null)
          }}
        >
          {reviews.isPending ? (
            <LoadingStatus>در حال بارگذاری دیدگاه‌ها…</LoadingStatus>
          ) : reviews.isError ? (
            <div className="px-6 py-4">
              <ErrorAlert>{operatorErrorMessage(reviews.error)}</ErrorAlert>
            </div>
          ) : reviews.data.reviews.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle px-6 py-4">
              دیدگاهی در این فهرست نیست.
            </Text>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table className="whitespace-nowrap">
                  <Table.Header>
                    <Table.Row>
                      <Table.HeaderCell>محصول</Table.HeaderCell>
                      <Table.HeaderCell>نام</Table.HeaderCell>
                      <Table.HeaderCell>تاریخ ثبت</Table.HeaderCell>
                      <Table.HeaderCell>خرید</Table.HeaderCell>
                      <Table.HeaderCell>
                        <span className="sr-only">بررسی</span>
                      </Table.HeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {reviews.data.reviews.map((review) => (
                      <Table.Row key={review.id}>
                        <Table.Cell>{productTitle(review)}</Table.Cell>
                        <Table.Cell>{review.display_name}</Table.Cell>
                        <Table.Cell>{faDateTime(review.submitted_at)}</Table.Cell>
                        <Table.Cell>
                          <VerificationBadge review={review} />
                        </Table.Cell>
                        <Table.Cell className="text-end">
                          <Button
                            type="button"
                            size="small"
                            variant="secondary"
                            aria-label={`بررسی دیدگاه ${review.display_name}`}
                            onClick={() => {
                              setOutcome(null)
                              setSelected(review)
                            }}
                          >
                            بررسی
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              </div>
              <Pager page={page} pages={pages} onChange={setPage} />
            </>
          )}
        </StateTabs>
      </Container>
      {selected ? (
        <ReviewDrawer
          key={selected.id}
          review={selected}
          onClose={() => setSelected(null)}
          onDone={(message) => {
            setSelected(null)
            setOutcome(message)
          }}
        />
      ) : null}
    </OperatorPage>
  )
}

const VerificationBadge = ({ review }: { review: OperatorReview }) => (
  <Badge size="2xsmall" color={review.verification === "verified_purchase" ? "green" : "grey"}>
    {VERIFICATION_LABELS[review.verification]}
  </Badge>
)

type ReviewAction =
  | { kind: "approve" }
  | { kind: "reject"; reason: string }
  | { kind: "reply"; text: string }

const SUCCESS_MESSAGES: Record<ReviewAction["kind"], string> = {
  approve: "دیدگاه پذیرفته شد.",
  reject: "دیدگاه رد شد.",
  reply: "پاسخ رسمی ثبت شد.",
}

const actionRequest = (review: OperatorReview, action: ReviewAction) => {
  const base = `/admin/product-reviews/${encodeURIComponent(review.id)}` as const
  switch (action.kind) {
    case "approve":
      return operatorRequest(`${base}/approve`, {
        method: "POST",
        body: { expectedRevision: review.revision },
      })
    case "reject":
      return operatorRequest(`${base}/reject`, {
        method: "POST",
        body: { expectedRevision: review.revision, rejectionReason: action.reason },
      })
    case "reply":
      return operatorRequest(`${base}/reply`, {
        method: "POST",
        body: { expectedRevision: review.revision, text: action.text },
      })
  }
}

const ReviewDrawer = ({
  review,
  onClose,
  onDone,
}: {
  review: OperatorReview
  onClose: () => void
  onDone: (message: string) => void
}) => {
  const queryClient = useQueryClient()
  const inFlight = useRef(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [reply, setReply] = useState("")
  const [replyError, setReplyError] = useState<string | null>(null)
  const reasonId = useId()
  const replyId = useId()

  const mutation = useMutation({
    mutationFn: (action: ReviewAction) => actionRequest(review, action),
    onSuccess: (_result, action) => onDone(SUCCESS_MESSAGES[action.kind]),
    onSettled: () => queryClient.invalidateQueries({ queryKey: REVIEWS_KEY }),
  })

  const submit = (action: ReviewAction) => {
    if (inFlight.current) return
    inFlight.current = true
    mutation.mutate(action, {
      onSettled: () => {
        inFlight.current = false
      },
    })
  }

  // After a stale refusal this snapshot is out of date: no further actions
  // until the moderator reopens the review from the refreshed list.
  const stale = mutation.error instanceof OperatorRequestError && mutation.error.kind === "stale"
  const busy = mutation.isPending || stale
  const pendingKind = mutation.isPending ? mutation.variables?.kind : undefined
  const verification = VERIFICATION_LABELS[review.verification]
  const existingReply = review.replies?.[0] ?? null

  return (
    <OperatorDrawer
      open
      onClose={onClose}
      title={`دیدگاه ${review.display_name}`}
      description={`درباره‌ی ${productTitle(review)}`}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <Text asChild size="small" className="text-ui-fg-subtle">
          <dt>تاریخ ثبت</dt>
        </Text>
        <Text asChild size="small">
          <dd>{faDateTime(review.submitted_at)}</dd>
        </Text>
        <Text asChild size="small" className="text-ui-fg-subtle">
          <dt>خرید</dt>
        </Text>
        <dd>
          <VerificationBadge review={review} />
        </dd>
      </dl>
      <Text asChild size="small" className="whitespace-pre-wrap">
        <blockquote>{review.text}</blockquote>
      </Text>

      {mutation.isError ? <ErrorAlert>{operatorErrorMessage(mutation.error)}</ErrorAlert> : null}

      {review.state === "pending" ? (
        <div className="flex flex-col gap-y-3">
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              label="پذیرفتن"
              pending={pendingKind === "approve"}
              disabled={busy}
              title="این دیدگاه پذیرفته شود؟"
              description={`پس از پذیرش، دیدگاه با برچسب «${verification}» در صفحه‌ی محصول نمایش داده می‌شود.`}
              confirmLabel="بله، پذیرفته شود"
              onConfirm={() => submit({ kind: "approve" })}
            />
            {rejecting ? null : (
              <Button
                type="button"
                size="small"
                variant="secondary"
                disabled={busy}
                onClick={() => setRejecting(true)}
              >
                ردکردن
              </Button>
            )}
          </div>
          {rejecting ? (
            <div className="flex flex-col gap-y-2">
              <Label htmlFor={`${reasonId}-field`} size="small" weight="plus">
                دلیل رد
              </Label>
              <Textarea
                id={`${reasonId}-field`}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value)
                  setReasonError(null)
                }}
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `${reasonId}-error` : undefined}
              />
              <FieldError id={`${reasonId}-error`} message={reasonError} />
              <div>
                <ConfirmButton
                  label="ثبت رد"
                  danger
                  pending={pendingKind === "reject"}
                  disabled={busy}
                  title="این دیدگاه رد شود؟"
                  description="دیدگاه منتشر نمی‌شود و دلیل رد در سابقه ثبت می‌شود."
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
          ) : null}
        </div>
      ) : null}

      {review.state === "rejected" ? (
        <div className="flex flex-col gap-y-1">
          <Text size="small" weight="plus">
            دلیل رد
          </Text>
          <Text size="small">{review.rejection_reason ?? "—"}</Text>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {`ردشده در ${faDateTime(review.moderated_at)}`}
          </Text>
        </div>
      ) : null}

      {review.state === "approved" && existingReply ? (
        <div className="flex flex-col gap-y-1">
          <Text size="small" weight="plus">
            پاسخ رسمی فروشگاه
          </Text>
          <Text size="small" className="whitespace-pre-wrap">
            {existingReply.text}
          </Text>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {`ثبت‌شده در ${faDateTime(existingReply.replied_at)}`}
          </Text>
        </div>
      ) : null}

      {review.state === "approved" && !existingReply ? (
        <div className="flex flex-col gap-y-2">
          <Label htmlFor={`${replyId}-field`} size="small" weight="plus">
            پاسخ رسمی فروشگاه
          </Label>
          <Text size="xsmall" className="text-ui-fg-subtle">
            فقط یک پاسخ ممکن است و پس از ثبت ویرایش نمی‌شود.
          </Text>
          <Textarea
            id={`${replyId}-field`}
            value={reply}
            onChange={(event) => {
              setReply(event.target.value)
              setReplyError(null)
            }}
            aria-invalid={replyError ? true : undefined}
            aria-describedby={replyError ? `${replyId}-error` : undefined}
          />
          <FieldError id={`${replyId}-error`} message={replyError} />
          <div>
            <ConfirmButton
              label="ثبت پاسخ رسمی"
              pending={pendingKind === "reply"}
              disabled={busy}
              title="پاسخ رسمی ثبت شود؟"
              description="پاسخ زیر این دیدگاه در صفحه‌ی محصول نمایش داده می‌شود و بعداً ویرایش نمی‌شود."
              confirmLabel="بله، ثبت شود"
              check={() => {
                const problem = textProblem(
                  reply,
                  REPLY_MAX,
                  "متن پاسخ را بنویسید.",
                  `پاسخ حداکثر ${faNumber(REPLY_MAX)} نویسه است.`,
                )
                setReplyError(problem)
                return problem === null
              }}
              onConfirm={() => submit({ kind: "reply", text: reply.trim() })}
            />
          </div>
        </div>
      ) : null}
    </OperatorDrawer>
  )
}
