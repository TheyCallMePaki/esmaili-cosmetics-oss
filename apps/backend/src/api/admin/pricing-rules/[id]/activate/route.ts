import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { activatePricingWorkflow } from "../../../../../workflows/catalog-pricing/activate-pricing"
import { parsePricingActivation, requirePricingActor } from "../../validation"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requirePricingActor(req.auth_context?.actor_id)
  const { expected_revision } = parsePricingActivation(req.body)
  const { result } = await activatePricingWorkflow(req.scope).run({
    input: {
      rule_version_id: req.params.id,
      expected_revision,
      actor_id: actorId,
      activated_at: new Date(),
      audit_event: {
        action: "catalog.pricing.activate",
        target_type: "pricing_rule_version",
        target_id: req.params.id,
      },
    },
  })
  if (!result) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Pricing activation finished without a result",
    )
  }
  res.json({
    activation: {
      rule_version_id: result.ruleVersionId,
      rule_revision: result.ruleRevision,
      affected_count: result.affectedCount,
      changed_count: result.lines.filter(
        (line) => line.oldSellingPriceToman !== line.newSellingPriceToman,
      ).length,
      audit_event_id: result.auditEventId,
    },
  })
}
