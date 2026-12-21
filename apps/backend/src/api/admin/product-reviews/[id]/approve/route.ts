import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { moderateReviewWorkflow } from "../../../../../workflows/product-review/moderate-review"
import {
  parseReviewApproval,
  requireProductReviewActor,
} from "../../validation"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requireProductReviewActor(req.auth_context?.actor_id)
  const input = parseReviewApproval(req.body)
  const { result } = await moderateReviewWorkflow(req.scope).run({
    input: {
      review_id: req.params.id,
      decision: "approved",
      rejection_reason: null,
      ...input,
      actor_id: actorId,
      occurred_at: new Date(),
      audit_event: {
        action: "catalog.review.approve",
        target_type: "product_review",
        target_id: req.params.id,
      },
    },
  })
  res.json({ review: result })
}
