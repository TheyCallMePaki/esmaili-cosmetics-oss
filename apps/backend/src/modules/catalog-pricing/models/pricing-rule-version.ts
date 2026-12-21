import { model } from "@medusajs/framework/utils"
import { PricingOverride } from "./pricing-override"
import { VariantPriceSource } from "./variant-price-source"

export const PricingRuleVersion = model
  .define("pricing_rule_version", {
    id: model.id({ prefix: "prule" }).primaryKey(),
    version: model.number(),
    revision: model.number().default(1),
    status: model
      .enum(["draft", "active", "superseded", "discarded"])
      .default("draft"),
    global_margin_basis_points: model.number(),
    rounding_direction: model.enum(["up", "down", "nearest"]),
    rounding_quantum_toman: model.bigNumber(),
    created_by: model.text(),
    activated_by: model.text().nullable(),
    activated_at: model.dateTime().nullable(),
    superseded_at: model.dateTime().nullable(),
    discarded_by: model.text().nullable(),
    discarded_at: model.dateTime().nullable(),
    overrides: model.hasMany(() => PricingOverride, {
      mappedBy: "pricing_rule_version",
    }),
    variant_price_sources: model.hasMany(() => VariantPriceSource, {
      mappedBy: "pricing_rule_version",
    }),
  })
  .checks([
    { name: "pricing_rule_version_number_positive", expression: "version > 0" },
    { name: "pricing_rule_version_revision_positive", expression: "revision > 0" },
    {
      name: "pricing_rule_version_margin_non_negative",
      expression: "global_margin_basis_points >= 0",
    },
    {
      name: "pricing_rule_version_quantum_positive",
      expression: "rounding_quantum_toman > 0",
    },
  ])
  .indexes([
    {
      name: "IDX_pricing_rule_version_unique",
      on: ["version"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_pricing_rule_version_one_active",
      on: ["status"],
      unique: true,
      where: "deleted_at IS NULL AND status = 'active'",
    },
  ])

export default PricingRuleVersion
