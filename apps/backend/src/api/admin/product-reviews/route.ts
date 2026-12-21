import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { parseReviewListQuery } from "./validation"

// Moderation queue: one state at a time, oldest submission first, with the
// linked product so the moderator knows what the review is about.
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { state, limit, offset } = parseReviewListQuery(req.query)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data, metadata } = await query.graph({
    entity: "product_review",
    fields: [
      "id",
      "display_name",
      "text",
      "state",
      "verification",
      "submitted_at",
      "revision",
      "moderated_by",
      "moderated_at",
      "rejection_reason",
      "replies.id",
      "replies.text",
      "replies.replied_by",
      "replies.replied_at",
      "product.id",
      "product.title",
    ],
    filters: { state },
    pagination: {
      skip: offset,
      take: limit,
      order: { submitted_at: "ASC", id: "ASC" },
    },
  })
  res.json({ reviews: data, count: metadata?.count ?? data.length })
}
