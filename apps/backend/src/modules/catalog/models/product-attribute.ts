import { model } from "@medusajs/framework/utils"
import { ProductProfile } from "./product-profile"

export const ProductAttribute = model
  .define("product_attribute", {
    id: model.id({ prefix: "catattr" }).primaryKey(),
    product_profile: model.belongsTo(() => ProductProfile, {
      mappedBy: "attributes",
    }),
    code: model.text(),
    value: model.text(),
    label: model.text(),
    display_value: model.text(),
    is_filterable: model.boolean().default(true),
    rank: model.number().default(0),
  })
  .indexes([
    {
      name: "IDX_product_attribute_unique",
      on: ["product_profile_id", "code", "value"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_product_attribute_filter",
      on: ["code", "value"],
      where: "deleted_at IS NULL AND is_filterable = true",
    },
  ])

export default ProductAttribute
