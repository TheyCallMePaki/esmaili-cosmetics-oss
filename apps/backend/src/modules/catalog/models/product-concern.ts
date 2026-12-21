import { model } from "@medusajs/framework/utils"
import { Concern } from "./concern"
import { ProductProfile } from "./product-profile"

export const ProductConcern = model
  .define("product_concern", {
    id: model.id({ prefix: "catpc" }).primaryKey(),
    product_profile: model.belongsTo(() => ProductProfile, {
      mappedBy: "product_concerns",
    }),
    concern: model.belongsTo(() => Concern, {
      mappedBy: "product_concerns",
    }),
    rank: model.number().default(0),
  })
  .indexes([
    {
      name: "IDX_product_concern_unique",
      on: ["product_profile_id", "concern_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_product_concern_concern_id",
      on: ["concern_id"],
      where: "deleted_at IS NULL",
    },
  ])

export default ProductConcern
