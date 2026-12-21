import { model } from "@medusajs/framework/utils"
import { ProductConcern } from "./product-concern"

export const Concern = model
  .define("concern", {
    id: model.id({ prefix: "concern" }).primaryKey(),
    name: model.text().searchable(),
    handle: model.text().searchable(),
    description: model.text().nullable(),
    rank: model.number().default(0),
    is_active: model.boolean().default(true),
    source_reference: model.text().nullable(),
    reviewed_at: model.dateTime().nullable(),
    product_concerns: model.hasMany(() => ProductConcern, {
      mappedBy: "concern",
    }),
  })
  .indexes([
    {
      name: "IDX_concern_handle_unique",
      on: ["handle"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_concern_rank",
      on: ["rank"],
      where: "deleted_at IS NULL",
    },
  ])

export default Concern
