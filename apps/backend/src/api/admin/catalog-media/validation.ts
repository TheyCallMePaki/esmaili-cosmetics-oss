import { MedusaError } from "@medusajs/framework/utils"
import type {
  MediaPurpose,
  MediaSourceType,
  PackagingMatchChecklist,
} from "../../../modules/catalog-media/models/media-asset"

const DIGEST_PATTERN = /^[a-f0-9]{64}$/u
const PURPOSES = new Set<MediaPurpose>([
  "primary",
  "gallery",
  "texture",
  "scale",
])
const SOURCE_TYPES = new Set<MediaSourceType>([
  "manufacturer",
  "authorized_distributor",
  "packaging",
  "store_owned",
])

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

const requiredString = (value: unknown, name: string): string => {
  if (typeof value !== "string") return invalid(`${name} must be a string`)
  return value
}

const nullableString = (value: unknown, name: string): string | null => {
  if (value == null) return null
  return requiredString(value, name)
}

export type ParsedProcessMediaMetadata = {
  product_id: string
  product_variant_id: string | null
  purpose: MediaPurpose
  alt_text: string
  sort_order: number
  source_type: MediaSourceType
  source_url: string | null
  store_owned_reference: string | null
  permission_basis: string
  packaging_match_checklist: PackagingMatchChecklist
}

export const parseProcessMediaMetadata = (
  encoded: unknown,
): ParsedProcessMediaMetadata => {
  if (typeof encoded !== "string" || encoded.length === 0) {
    return invalid("Catalog media upload requires one metadata JSON field")
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(encoded)
  } catch {
    return invalid("Catalog media metadata must be valid JSON")
  }
  const value = record(parsed, "Catalog media metadata")
  exactKeys(
    value,
    [
      "productId",
      "productVariantId",
      "purpose",
      "altText",
      "sortOrder",
      "sourceType",
      "sourceUrl",
      "storeOwnedReference",
      "permissionBasis",
      "packagingMatchChecklist",
    ],
    "Catalog media metadata",
  )

  if (typeof value.purpose !== "string" || !PURPOSES.has(value.purpose as MediaPurpose)) {
    invalid("Catalog media purpose is unsupported")
  }
  if (
    typeof value.sourceType !== "string" ||
    !SOURCE_TYPES.has(value.sourceType as MediaSourceType)
  ) {
    invalid("Catalog media source type is unsupported")
  }
  if (!Number.isSafeInteger(value.sortOrder) || (value.sortOrder as number) < 0) {
    invalid("Catalog media sort order must be a non-negative safe integer")
  }

  const checklist = record(
    value.packagingMatchChecklist,
    "Packaging match checklist",
  )
  exactKeys(
    checklist,
    ["brand", "productName", "variantOrSize", "packagingVersion", "notes"],
    "Packaging match checklist",
  )
  for (const key of [
    "brand",
    "productName",
    "variantOrSize",
    "packagingVersion",
  ]) {
    if (typeof checklist[key] !== "boolean") {
      invalid("Packaging match checklist requires every explicit boolean decision")
    }
  }

  return {
    product_id: requiredString(value.productId, "Catalog media product ID"),
    product_variant_id: nullableString(
      value.productVariantId,
      "Catalog media product variant ID",
    ),
    purpose: value.purpose as MediaPurpose,
    alt_text: requiredString(value.altText, "Catalog media alt text"),
    sort_order: value.sortOrder as number,
    source_type: value.sourceType as MediaSourceType,
    source_url: nullableString(value.sourceUrl, "Catalog media source URL"),
    store_owned_reference: nullableString(
      value.storeOwnedReference,
      "Catalog media store-owned reference",
    ),
    permission_basis: requiredString(
      value.permissionBasis,
      "Catalog media permission basis",
    ),
    packaging_match_checklist: {
      brand: checklist.brand as boolean,
      product_name: checklist.productName as boolean,
      variant_or_size: checklist.variantOrSize as boolean,
      packaging_version: checklist.packagingVersion as boolean,
      notes:
        checklist.notes == null
          ? undefined
          : requiredString(checklist.notes, "Packaging checklist notes"),
    },
  }
}

export const parseReviewExpectation = (
  body: unknown,
): {
  expected_revision: number
  expected_master_digest_sha256: string
} => {
  const value = record(body, "Catalog media review request")
  exactKeys(
    value,
    ["expectedRevision", "expectedMasterDigestSha256"],
    "Catalog media review request",
  )
  if (!Number.isSafeInteger(value.expectedRevision) || (value.expectedRevision as number) <= 0) {
    invalid("Catalog media review requires a positive expected revision")
  }
  if (
    typeof value.expectedMasterDigestSha256 !== "string" ||
    !DIGEST_PATTERN.test(value.expectedMasterDigestSha256)
  ) {
    invalid("Catalog media review requires a lowercase SHA-256 master digest")
  }
  return {
    expected_revision: value.expectedRevision as number,
    expected_master_digest_sha256: value.expectedMasterDigestSha256 as string,
  }
}

export const parseRejection = (
  body: unknown,
): {
  expected_revision: number
  expected_master_digest_sha256: string
  rejection_reason: string
} => {
  const value = record(body, "Catalog media rejection request")
  exactKeys(
    value,
    ["expectedRevision", "expectedMasterDigestSha256", "rejectionReason"],
    "Catalog media rejection request",
  )
  const expectation = parseReviewExpectation({
    expectedRevision: value.expectedRevision,
    expectedMasterDigestSha256: value.expectedMasterDigestSha256,
  })
  return {
    ...expectation,
    rejection_reason: requiredString(
      value.rejectionReason,
      "Catalog media rejection reason",
    ),
  }
}

export const requireCatalogMediaActor = (actorId: string | undefined) => {
  if (!actorId) {
    return invalid("Catalog media operation requires an authenticated actor")
  }
  return actorId
}

const MEDIA_LIST_STATES = new Set(["editing", "review", "approved"])
const MEDIA_LIST_MAX_LIMIT = 50
const MEDIA_LIST_MAX_OFFSET = 10_000

const boundedInteger = (
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) => {
  if (value === undefined) return fallback
  if (typeof value !== "string" || !/^\d+$/u.test(value)) {
    return invalid("Catalog media list paging must be a whole number")
  }
  const parsed = Number(value)
  if (parsed < minimum || parsed > maximum) {
    return invalid("Catalog media list paging is out of range")
  }
  return parsed
}

// The operator list: one reviewable state at a time, bounded paging.
export const parseMediaListQuery = (query: unknown) => {
  const value = record(query, "Catalog media list query")
  exactKeys(value, ["state", "limit", "offset"], "Catalog media list query")
  const state = value.state ?? "review"
  if (typeof state !== "string" || !MEDIA_LIST_STATES.has(state)) {
    return invalid("Catalog media list state is unsupported")
  }
  return {
    state: state as "editing" | "review" | "approved",
    limit: boundedInteger(value.limit, 20, 1, MEDIA_LIST_MAX_LIMIT),
    offset: boundedInteger(value.offset, 0, 0, MEDIA_LIST_MAX_OFFSET),
  }
}

