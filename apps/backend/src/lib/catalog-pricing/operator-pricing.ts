import type { RepricingPreview } from "../../workflows/catalog-pricing/preview-repricing"

// The operator views of pricing. Prices are integer Toman only: the IRR
// projection and the price-source record IDs stay on the server. The preview
// shows the imported price so the operator can check the margin; it is an
// operator-only fact and never reaches a public DTO.

type PricingOverrideRecord = {
  id: string
  scope: "product" | "category"
  target_id: string
  margin_basis_points: number
}

type PricingRuleRecord = {
  id: string
  version: number
  revision: number
  status: "draft" | "active" | "superseded" | "discarded"
  global_margin_basis_points: number
  rounding_direction: "up" | "down" | "nearest"
  rounding_quantum_toman: number | string
  created_by: string
  created_at: Date | string
  activated_by: string | null
  activated_at: Date | string | null
  superseded_at: Date | string | null
  discarded_by: string | null
  discarded_at: Date | string | null
  overrides?: PricingOverrideRecord[] | null
}

const iso = (value: Date | string | null | undefined) =>
  value == null ? null : new Date(value).toISOString()

const SCOPE_ORDER = { product: 0, category: 1 } as const

export const pricingOverrideTargetIds = (rules: PricingRuleRecord[]) => {
  const overrides = rules.flatMap((rule) => rule.overrides ?? [])
  const idsFor = (scope: PricingOverrideRecord["scope"]) => [
    ...new Set(
      overrides
        .filter((override) => override.scope === scope)
        .map((override) => override.target_id),
    ),
  ]
  return { productIds: idsFor("product"), categoryIds: idsFor("category") }
}

export const toOperatorPricingRule = (
  rule: PricingRuleRecord,
  targetTitles: ReadonlyMap<string, string>,
) => ({
  id: rule.id,
  version: rule.version,
  revision: rule.revision,
  status: rule.status,
  global_margin_basis_points: rule.global_margin_basis_points,
  rounding_direction: rule.rounding_direction,
  rounding_quantum_toman: Number(rule.rounding_quantum_toman),
  created_by: rule.created_by,
  created_at: iso(rule.created_at),
  activated_by: rule.activated_by,
  activated_at: iso(rule.activated_at),
  superseded_at: iso(rule.superseded_at),
  discarded_by: rule.discarded_by,
  discarded_at: iso(rule.discarded_at),
  overrides: [...(rule.overrides ?? [])]
    .sort(
      (left, right) =>
        SCOPE_ORDER[left.scope] - SCOPE_ORDER[right.scope] ||
        left.target_id.localeCompare(right.target_id),
    )
    .map((override) => ({
      id: override.id,
      scope: override.scope,
      target_id: override.target_id,
      target_title: targetTitles.get(override.target_id) ?? null,
      margin_basis_points: override.margin_basis_points,
    })),
})

export const toOperatorPricingPreview = (
  preview: RepricingPreview,
  productTitles: ReadonlyMap<string, string>,
  variantTitles: ReadonlyMap<string, string>,
) => ({
  rule_version_id: preview.ruleVersionId,
  rule_revision: preview.ruleRevision,
  affected_count: preview.affectedCount,
  changed_count: preview.lines.filter(
    (line) => line.oldSellingPriceToman !== line.newSellingPriceToman,
  ).length,
  lines: preview.lines.map((line) => ({
    stable_sku: line.stableSku,
    product_id: line.productId,
    product_title: productTitles.get(line.productId) ?? null,
    variant_id: line.productVariantId,
    variant_title: variantTitles.get(line.productVariantId) ?? null,
    imported_value_toman: line.importedValueToman,
    old_selling_price_toman: line.oldSellingPriceToman,
    new_selling_price_toman: line.newSellingPriceToman,
    rule_source: {
      scope: line.resolvedRuleSource.scope,
      target_id:
        line.resolvedRuleSource.scope === "global"
          ? null
          : line.resolvedRuleSource.targetId,
      margin_basis_points: line.resolvedRuleSource.marginBasisPoints,
    },
  })),
})
