import { model } from "@medusajs/framework/utils"

export const CatalogAlias = model
  .define("catalog_alias", {
    id: model.id({ prefix: "catalias" }).primaryKey(),
    target_type: model.enum(["product", "brand", "category", "concern"]),
    target_id: model.text(),
    value: model.text(),
    normalized_value: model.text().searchable(),
    reviewed_by: model.text(),
    reviewed_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_catalog_alias_target_normalized_unique",
      on: ["target_type", "target_id", "normalized_value"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_catalog_alias_normalized",
      on: ["normalized_value"],
      where: "deleted_at IS NULL",
    },
  ])

export default CatalogAlias
