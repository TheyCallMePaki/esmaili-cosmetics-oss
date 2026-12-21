import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { submitMediaReviewWorkflow } from "../../../../../workflows/catalog-media/submit-review"
import {
  parseReviewExpectation,
  requireCatalogMediaActor,
} from "../../validation"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requireCatalogMediaActor(req.auth_context?.actor_id)
  const expectation = parseReviewExpectation(req.body)
  const { result } = await submitMediaReviewWorkflow(req.scope).run({
    input: {
      asset_id: req.params.id,
      ...expectation,
      actor_id: actorId,
      occurred_at: new Date(),
      audit_event: {
        action: "catalog.media.submit-review",
        target_type: "media_asset",
        target_id: req.params.id,
      },
    },
  })
  res.json({ media: result })
}
