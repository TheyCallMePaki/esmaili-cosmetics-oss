import { model } from "@medusajs/framework/utils"
import { Brand } from "./brand"
import { ProductAttribute } from "./product-attribute"
import { ProductConcern } from "./product-concern"

export const ProductProfile = model
  .define("product_profile", {
    id: model.id({ prefix: "catprof" }).primaryKey(),
    brand: model.belongsTo(() => Brand, {
      mappedBy: "profiles",
    }),
    factual_review_state: model
      .enum(["draft", "source_recorded", "reviewed"])
      .default("draft"),
    is_featured: model.boolean().default(false),
    product_concerns: model.hasMany(() => ProductConcern, {
      mappedBy: "product_profile",
    }),
    attributes: model.hasMany(() => ProductAttribute, {
      mappedBy: "product_profile",
    }),
  })
  .cascades({
    delete: ["product_concerns", "attributes"],
  })
  .indexes([
    {
      name: "IDX_product_profile_brand_id",
      on: ["brand_id"],
      where: "deleted_at IS NULL",
    },
  ])

export default ProductProfile
