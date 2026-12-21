import { model } from "@medusajs/framework/utils"
import { ProductReview } from "./product-review"

export const ReviewReply = model
  .define("review_reply", {
    id: model.id({ prefix: "reviewreply" }).primaryKey(),
    product_review: model.belongsTo(() => ProductReview, {
      mappedBy: "replies",
    }),
    text: model.text(),
    replied_by: model.text(),
    replied_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_review_reply_product_review_unique",
      on: ["product_review_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default ReviewReply
