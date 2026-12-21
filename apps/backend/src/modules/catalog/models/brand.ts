import { model } from "@medusajs/framework/utils"
import { ProductProfile } from "./product-profile"

export const Brand = model
  .define("brand", {
    id: model.id({ prefix: "brand" }).primaryKey(),
    name: model.text().searchable(),
    handle: model.text().searchable(),
    rank: model.number().default(0),
    is_active: model.boolean().default(true),
    source_reference: model.text().nullable(),
    reviewed_at: model.dateTime().nullable(),
    profiles: model.hasMany(() => ProductProfile, {
      mappedBy: "brand",
    }),
  })
  .indexes([
    {
      name: "IDX_brand_handle_unique",
      on: ["handle"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_brand_rank",
      on: ["rank"],
      where: "deleted_at IS NULL",
    },
  ])

export default Brand
