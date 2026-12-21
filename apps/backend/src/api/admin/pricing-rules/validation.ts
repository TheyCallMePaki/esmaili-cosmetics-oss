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

// 100,000 basis points is a 1,000% margin; anything above is a typo.
const MAX_MARGIN_BASIS_POINTS = 100_000
const MAX_ROUNDING_QUANTUM_TOMAN = 1_000_000
const MAX_OVERRIDES = 500
const TARGET_PREFIX = { product: "prod_", category: "pcat_" } as const
const ROUNDING_DIRECTIONS = new Set(["up", "down", "nearest"])

const integerInRange = (
  value: unknown,
  minimum: number,
  maximum: number,
  name: string,
) => {
  if (
    !Number.isSafeInteger(value) ||
    (value as number) < minimum ||
    (value as number) > maximum
  ) {
    return invalid(`${name} must be a whole number from ${minimum} to ${maximum}`)
  }
  return value as number
}

const marginBasisPoints = (value: unknown, name: string) =>
  integerInRange(value, 0, MAX_MARGIN_BASIS_POINTS, name)

const parseOverride = (value: unknown) => {
  const override = record(value, "Pricing override")
  exactKeys(override, ["scope", "targetId", "marginBasisPoints"], "Pricing override")
  if (override.scope !== "product" && override.scope !== "category") {
    return invalid("Pricing override scope must be product or category")
  }
  const scope: "product" | "category" = override.scope
  const targetId = override.targetId
  if (
    typeof targetId !== "string" ||
    targetId.length > 64 ||
    !new RegExp(`^${TARGET_PREFIX[scope]}[0-9A-Za-z]+$`, "u").test(targetId)
  ) {
    return invalid(`Pricing override target must be a ${scope} ID`)
  }
  return {
    scope,
    target_id: targetId,
    margin_basis_points: marginBasisPoints(
      override.marginBasisPoints,
      "Pricing override margin basis points",
    ),
  }
}

const DRAFT_FIELDS = [
  "globalMarginBasisPoints",
  "roundingDirection",
  "roundingQuantumToman",
  "overrides",
] as const

const draftFields = (value: Record<string, unknown>) => {
  const roundingDirection = value.roundingDirection
  if (typeof roundingDirection !== "string" || !ROUNDING_DIRECTIONS.has(roundingDirection)) {
    return invalid("Pricing rounding direction must be up, down or nearest")
  }
  const rawOverrides = value.overrides ?? []
  if (!Array.isArray(rawOverrides) || rawOverrides.length > MAX_OVERRIDES) {
    return invalid(`Pricing overrides must be a list of at most ${MAX_OVERRIDES}`)
  }
  const overrides = rawOverrides.map(parseOverride)
  const targets = new Set(overrides.map((override) => `${override.scope}:${override.target_id}`))
  if (targets.size !== overrides.length) {
    return invalid("Pricing overrides must name each target once")
  }

  return {
    global_margin_basis_points: marginBasisPoints(
      value.globalMarginBasisPoints,
      "Pricing global margin basis points",
    ),
    rounding_direction: roundingDirection as "up" | "down" | "nearest",
    rounding_quantum_toman: integerInRange(
      value.roundingQuantumToman,
      1,
      MAX_ROUNDING_QUANTUM_TOMAN,
      "Pricing rounding quantum Toman",
    ),
    overrides,
  }
}

export const parsePricingDraft = (body: unknown) => {
  const value = record(body, "Pricing draft request")
  exactKeys(value, DRAFT_FIELDS, "Pricing draft request")
  return draftFields(value)
}

const positiveRevision = (value: unknown) => {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    return invalid("Pricing request requires a positive expected revision")
  }
  return value as number
}

// An edit replaces the whole draft, bound to the revision the operator saw.
export const parsePricingDraftEdit = (body: unknown) => {
  const value = record(body, "Pricing draft edit request")
  exactKeys(
    value,
    ["expectedRevision", ...DRAFT_FIELDS],
    "Pricing draft edit request",
  )
  return {
    expected_revision: positiveRevision(value.expectedRevision),
    ...draftFields(value),
  }
}

const parseRevisionOnly = (body: unknown, name: string) => {
  const value = record(body, name)
  exactKeys(value, ["expectedRevision"], name)
  return { expected_revision: positiveRevision(value.expectedRevision) }
}

export const parsePricingActivation = (body: unknown) =>
  parseRevisionOnly(body, "Pricing activation request")

export const parsePricingDiscard = (body: unknown) =>
  parseRevisionOnly(body, "Pricing discard request")

export const parsePricingPreviewQuery = (query: unknown) => {
  const value = record(query, "Pricing preview query")
  exactKeys(value, ["expectedRevision"], "Pricing preview query")
  const raw = value.expectedRevision
  if (typeof raw !== "string" || !/^\d+$/u.test(raw)) {
    return invalid("Pricing preview requires a positive expected revision")
  }
  return { expected_revision: positiveRevision(Number(raw)) }
}

const RULE_LIST_MAX_LIMIT = 50
const RULE_LIST_MAX_OFFSET = 10_000

const boundedInteger = (
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) => {
  if (value === undefined) return fallback
  if (typeof value !== "string" || !/^\d+$/u.test(value)) {
    return invalid("Pricing rule list paging must be a whole number")
  }
  const parsed = Number(value)
  if (parsed < minimum || parsed > maximum) {
    return invalid("Pricing rule list paging is out of range")
  }
  return parsed
}

export const parsePricingRuleListQuery = (query: unknown) => {
  const value = record(query, "Pricing rule list query")
  exactKeys(value, ["limit", "offset"], "Pricing rule list query")
  return {
    limit: boundedInteger(value.limit, 20, 1, RULE_LIST_MAX_LIMIT),
    offset: boundedInteger(value.offset, 0, 0, RULE_LIST_MAX_OFFSET),
  }
}

export const requirePricingActor = (actorId: string | undefined) => {
  if (!actorId) {
    return invalid("Pricing operation requires an authenticated actor")
  }
  return actorId
}
