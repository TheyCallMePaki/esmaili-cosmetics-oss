import { MedusaError } from "@medusajs/framework/utils"

const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
}

const record = (value: unknown, name: string): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return invalid(`${name} must be an object`)
  }
  return value as Record<string, unknown>
}

const exactKeys = (
  value: Record<string, unknown>,
  allowed: readonly string[],
  name: string,
) => {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    invalid(`${name} contains an unsupported field`)
  }
}

const expectedRevision = (value: unknown) => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    invalid("Product review requires a non-negative expected revision")
  }
  return value as number
}

const requiredString = (value: unknown, name: string): string => {
  if (typeof value !== "string") invalid(`${name} must be a string`)
  return value as string
}

export const parseReviewApproval = (body: unknown) => {
  const value = record(body, "Product review approval request")
  exactKeys(value, ["expectedRevision"], "Product review approval request")
  return { expected_revision: expectedRevision(value.expectedRevision) }
}

export const parseReviewRejection = (body: unknown) => {
  const value = record(body, "Product review rejection request")
  exactKeys(
    value,
    ["expectedRevision", "rejectionReason"],
    "Product review rejection request",
  )
  return {
    expected_revision: expectedRevision(value.expectedRevision),
    rejection_reason: requiredString(
      value.rejectionReason,
      "Product review rejection reason",
    ),
  }
}

export const parseOfficialReply = (body: unknown) => {
  const value = record(body, "Official reply request")
  exactKeys(value, ["expectedRevision", "text"], "Official reply request")
  return {
    expected_revision: expectedRevision(value.expectedRevision),
    text: requiredString(value.text, "Official reply text"),
  }
}

const REVIEW_LIST_STATES = new Set(["pending", "approved", "rejected"])
const REVIEW_LIST_MAX_LIMIT = 50
const REVIEW_LIST_MAX_OFFSET = 10_000

const boundedInteger = (
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) => {
  if (value === undefined) return fallback
  if (typeof value !== "string" || !/^\d+$/u.test(value)) {
    return invalid("Product review list paging must be a whole number")
  }
  const parsed = Number(value)
  if (parsed < minimum || parsed > maximum) {
    return invalid("Product review list paging is out of range")
  }
  return parsed
}

export const parseReviewListQuery = (query: unknown) => {
  const value = record(query, "Product review list query")
  exactKeys(value, ["state", "limit", "offset"], "Product review list query")
  const state = value.state ?? "pending"
  if (typeof state !== "string" || !REVIEW_LIST_STATES.has(state)) {
    return invalid("Product review list state is unsupported")
  }
  return {
    state: state as "pending" | "approved" | "rejected",
    limit: boundedInteger(value.limit, 20, 1, REVIEW_LIST_MAX_LIMIT),
    offset: boundedInteger(value.offset, 0, 0, REVIEW_LIST_MAX_OFFSET),
  }
}

export const requireProductReviewActor = (actorId: string | undefined) => {
  if (!actorId) {
    return invalid("Product review operation requires an authenticated actor")
  }
  return actorId
}
