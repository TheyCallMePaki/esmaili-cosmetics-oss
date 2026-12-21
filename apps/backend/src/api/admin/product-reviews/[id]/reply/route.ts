import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { replyToReviewWorkflow } from "../../../../../workflows/product-review/reply-to-review"
import {
  parseOfficialReply,
  requireProductReviewActor,
} from "../../validation"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requireProductReviewActor(req.auth_context?.actor_id)
  const input = parseOfficialReply(req.body)
  const { result } = await replyToReviewWorkflow(req.scope).run({
    input: {
      review_id: req.params.id,
      ...input,
      actor_id: actorId,
      occurred_at: new Date(),
      audit_event: {
        action: "catalog.review.reply",
        target_type: "product_review",
        target_id: req.params.id,
      },
    },
  })
  res.json({ review: result })
}
