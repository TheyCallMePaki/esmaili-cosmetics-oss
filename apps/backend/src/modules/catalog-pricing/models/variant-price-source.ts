import { model } from "@medusajs/framework/utils"
import { PricingRuleVersion } from "./pricing-rule-version"

export const VariantPriceSource = model
  .define("variant_price_source", {
    id: model.id({ prefix: "vprice" }).primaryKey(),
    stable_sku: model.text(),
    product_id: model.text(),
    product_variant_id: model.text(),
    imported_value_toman: model.bigNumber(),
    selling_price_toman: model.bigNumber().nullable(),
    source_import_row_id: model.text(),
    pricing_rule_version: model
      .belongsTo(() => PricingRuleVersion, {
        mappedBy: "variant_price_sources",
      })
      .nullable(),
  })
  .checks([
    {
      name: "variant_price_source_imported_non_negative",
      expression: "imported_value_toman >= 0",
    },
    {
      name: "variant_price_source_selling_non_negative",
      expression: "selling_price_toman IS NULL OR selling_price_toman >= 0",
    },
  ])
  .indexes([
    {
      name: "IDX_variant_price_source_sku_unique",
      on: ["stable_sku"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_variant_price_source_variant_unique",
      on: ["product_variant_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default VariantPriceSource
