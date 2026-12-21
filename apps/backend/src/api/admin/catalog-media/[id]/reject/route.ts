import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { rejectMediaWorkflow } from "../../../../../workflows/catalog-media/submit-review"
import { parseRejection, requireCatalogMediaActor } from "../../validation"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requireCatalogMediaActor(req.auth_context?.actor_id)
  const rejection = parseRejection(req.body)
  const { result } = await rejectMediaWorkflow(req.scope).run({
    input: {
      asset_id: req.params.id,
      ...rejection,
      actor_id: actorId,
      occurred_at: new Date(),
      audit_event: {
        action: "catalog.media.reject",
        target_type: "media_asset",
        target_id: req.params.id,
      },
    },
  })
  res.json({ media: result })
}
