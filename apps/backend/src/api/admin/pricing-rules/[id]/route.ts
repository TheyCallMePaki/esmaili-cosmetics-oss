import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { updatePricingDraftWorkflow } from "../../../../workflows/catalog-pricing/update-pricing-draft"
import { loadOperatorPricingRule } from "../load"
import { parsePricingDraftEdit } from "../validation"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  res.json({
    pricing_rule: await loadOperatorPricingRule(req.scope, req.params.id),
  })
}

// Edits a draft in place. Activated and discarded rules are frozen (409).
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { expected_revision, ...draft } = parsePricingDraftEdit(req.body)
  await updatePricingDraftWorkflow(req.scope).run({
    input: { ...draft, rule_version_id: req.params.id, expected_revision },
  })
  res.json({
    pricing_rule: await loadOperatorPricingRule(req.scope, req.params.id),
  })
}
