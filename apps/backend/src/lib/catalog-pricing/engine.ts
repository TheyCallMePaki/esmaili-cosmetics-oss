/* eslint-disable @medusajs/use-medusa-error-not-generic-error -- Pure domain code must not depend on Medusa. */
import {
  asToman,
  tomanToIrr,
  type Toman,
} from "@esmaili/catalog-domain"

const BASIS_POINT_SCALE = 10_000n

export type PricingRoundingDirection = "up" | "down" | "nearest"

export type PricingOverrideInput = {
  scope: "product" | "category"
  targetId: string
  marginBasisPoints: number
}

export type PricingRuleInput = {
  globalMarginBasisPoints: number
  roundingDirection: PricingRoundingDirection
  roundingQuantumToman: number
  overrides: readonly PricingOverrideInput[]
}

export type PricingContext = {
  productId: string
  categoryIds: readonly string[]
}

export type ResolvedPricingRuleSource =
  | {
      scope: "global"
      marginBasisPoints: number
    }
  | {
      scope: "product" | "category"
      targetId: string
      marginBasisPoints: number
    }

export type CatalogPriceCalculation = {
  sellingPriceToman: Toman
  projectionIrr: number
  resolvedRuleSource: ResolvedPricingRuleSource
}

const requireNonNegativeInteger = (value: number, label: string): void => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`)
  }
}

const requirePositiveInteger = (value: number, label: string): void => {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive safe integer`)
  }
}

const resolveRuleSource = (
  rule: PricingRuleInput,
  context: PricingContext,
): ResolvedPricingRuleSource => {
  requireNonNegativeInteger(
    rule.globalMarginBasisPoints,
    "Global margin basis points",
  )

  for (const override of rule.overrides) {
    requireNonNegativeInteger(
      override.marginBasisPoints,
      "Override margin basis points",
    )
    if (!override.targetId) {
      throw new RangeError("Pricing override target ID must not be empty")
    }
  }

  const productMatches = rule.overrides.filter(
    (override) =>
      override.scope === "product" && override.targetId === context.productId,
  )
  if (productMatches.length > 1) {
    throw new Error("Ambiguous product pricing overrides")
  }
  if (productMatches.length === 1) {
    const [override] = productMatches
    return {
      scope: "product",
      targetId: override.targetId,
      marginBasisPoints: override.marginBasisPoints,
    }
  }

  const categoryIds = new Set(context.categoryIds)
  const categoryMatches = rule.overrides.filter(
    (override) =>
      override.scope === "category" && categoryIds.has(override.targetId),
  )
  if (categoryMatches.length > 1) {
    throw new Error("Ambiguous category pricing overrides")
  }
  if (categoryMatches.length === 1) {
    const [override] = categoryMatches
    return {
      scope: "category",
      targetId: override.targetId,
      marginBasisPoints: override.marginBasisPoints,
    }
  }

  return {
    scope: "global",
    marginBasisPoints: rule.globalMarginBasisPoints,
  }
}

const roundToQuantum = (
  numerator: bigint,
  denominator: bigint,
  direction: PricingRoundingDirection,
): bigint => {
  if (direction === "down") {
    return numerator / denominator
  }
  if (direction === "up") {
    return (numerator + denominator - 1n) / denominator
  }
  if (direction === "nearest") {
    return (numerator + denominator / 2n) / denominator
  }

  throw new RangeError(`Unsupported pricing rounding direction: ${direction}`)
}

export const calculateCatalogPrice = (
  importedValueToman: Toman,
  rule: PricingRuleInput,
  context: PricingContext,
): CatalogPriceCalculation => {
  const importedValue = asToman(importedValueToman)
  requirePositiveInteger(rule.roundingQuantumToman, "Rounding quantum Toman")

  const resolvedRuleSource = resolveRuleSource(rule, context)
  const numerator =
    BigInt(importedValue) *
    (BASIS_POINT_SCALE + BigInt(resolvedRuleSource.marginBasisPoints))
  const quantum = BigInt(rule.roundingQuantumToman)
  const quantumCount = roundToQuantum(
    numerator,
    BASIS_POINT_SCALE * quantum,
    rule.roundingDirection,
  )
  const sellingPrice = quantumCount * quantum

  if (sellingPrice > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Selling price Toman must remain a safe integer")
  }

  const sellingPriceToman = asToman(Number(sellingPrice))

  return {
    sellingPriceToman,
    projectionIrr: tomanToIrr(sellingPriceToman),
    resolvedRuleSource,
  }
}
