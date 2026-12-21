import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { discardPricingDraftWorkflow } from "../../../../../workflows/catalog-pricing/discard-pricing-draft"
import { loadOperatorPricingRule } from "../../load"
import { parsePricingDiscard, requirePricingActor } from "../../validation"

// Throws a draft away. The record and its version number stay; the version
// history no longer lists it.
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requirePricingActor(req.auth_context?.actor_id)
  const { expected_revision } = parsePricingDiscard(req.body)
  await discardPricingDraftWorkflow(req.scope).run({
    input: {
      rule_version_id: req.params.id,
      expected_revision,
      actor_id: actorId,
      discarded_at: new Date(),
    },
  })
  res.json({
    pricing_rule: await loadOperatorPricingRule(req.scope, req.params.id),
  })
}
