import { model } from "@medusajs/framework/utils"
import { PricingRuleVersion } from "./pricing-rule-version"

export const PricingOverride = model
  .define("pricing_override", {
    id: model.id({ prefix: "prover" }).primaryKey(),
    pricing_rule_version: model.belongsTo(() => PricingRuleVersion, {
      mappedBy: "overrides",
    }),
    scope: model.enum(["product", "category"]),
    target_id: model.text(),
    margin_basis_points: model.number(),
  })
  .checks([
    {
      name: "pricing_override_margin_non_negative",
      expression: "margin_basis_points >= 0",
    },
  ])
  .indexes([
    {
      name: "IDX_pricing_override_unique",
      on: ["pricing_rule_version_id", "scope", "target_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default PricingOverride
