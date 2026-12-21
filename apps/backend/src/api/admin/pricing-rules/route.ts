import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { CATALOG_PRICING_MODULE } from "../../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../../modules/catalog-pricing/service"
import { createPricingDraftWorkflow } from "../../../workflows/catalog-pricing/create-pricing-draft"
import { loadOperatorPricingRule, toOperatorPricingRules } from "./load"
import {
  parsePricingDraft,
  parsePricingRuleListQuery,
  requirePricingActor,
} from "./validation"

// Version history, newest first. Discarded drafts are left out.
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { limit, offset } = parsePricingRuleListQuery(req.query)
  const service =
    req.scope.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
  const [rules, count] = await service.listAndCountPricingRuleVersions(
    { status: ["draft", "active", "superseded"] },
    { order: { version: "DESC" }, skip: offset, take: limit },
  )
  // Overrides load separately so a page limit never cuts a rule's overrides.
  const overrides = rules.length
    ? await service.listPricingOverrides({
        pricing_rule_version_id: rules.map((rule) => rule.id),
      })
    : []
  const withOverrides = rules.map((rule) => ({
    ...rule,
    overrides: overrides.filter(
      (override) => override.pricing_rule_version_id === rule.id,
    ),
  }))
  res.json({
    pricing_rules: await toOperatorPricingRules(req.scope, withOverrides as any),
    count,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const actorId = requirePricingActor(req.auth_context?.actor_id)
  const input = parsePricingDraft(req.body)
  const { result: ruleId } = await createPricingDraftWorkflow(req.scope).run({
    input: { ...input, actor_id: actorId },
  })
  res.json({ pricing_rule: await loadOperatorPricingRule(req.scope, ruleId) })
}
