import type {
  ReviewState,
  ReviewVerificationState,
} from "@esmaili/catalog-domain"
import { model } from "@medusajs/framework/utils"
import { ReviewReply } from "./review-reply"

export const ProductReview = model
  .define("product_review", {
    id: model.id({ prefix: "review" }).primaryKey(),
    display_name: model.text(),
    text: model.text(),
    state: model.enum(["pending", "approved", "rejected"]).default("pending"),
    verification: model
      .enum(["unverified", "verified_purchase"])
      .default("unverified"),
    submitted_at: model.dateTime(),
    revision: model.number().default(0),
    moderated_by: model.text().nullable(),
    moderated_at: model.dateTime().nullable(),
    rejection_reason: model.text().nullable(),
    replies: model.hasMany(() => ReviewReply, {
      mappedBy: "product_review",
    }),
  })
  .cascades({ delete: ["replies"] })
  .checks([
    {
      name: "product_review_revision_non_negative",
      expression: "revision >= 0",
    },
  ])
  .indexes([
    {
      name: "IDX_product_review_state_submitted_at",
      on: ["state", "submitted_at"],
      where: "deleted_at IS NULL",
    },
  ])

export type ProductReviewState = ReviewState
export type ProductReviewVerificationState = ReviewVerificationState

export default ProductReview
