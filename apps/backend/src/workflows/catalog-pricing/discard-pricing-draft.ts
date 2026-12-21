import {
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import { rethrowCatalogPricingWorkflowError } from "./errors"
import { PRICING_STATE_LOCK } from "./locks"

export type DiscardPricingDraftInput = {
  rule_version_id: string
  expected_revision: number
  actor_id: string
  discarded_at: Date | string
}

type RuleStateSnapshot = {
  id: string
  status: "draft" | "active" | "superseded" | "discarded"
  activated_by: string | null
  activated_at: Date | null
  superseded_at: Date | null
  discarded_by: string | null
  discarded_at: Date | null
}

const discardPricingRuleVersionStep = createStep(
  "discard-pricing-rule-version",
  async (input: DiscardPricingDraftInput, { container }) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    try {
      const current = await pricingService.retrievePricingRuleVersion(
        input.rule_version_id,
      )
      const snapshot: RuleStateSnapshot = {
        id: current.id,
        status: current.status,
        activated_by: current.activated_by,
        activated_at: current.activated_at,
        superseded_at: current.superseded_at,
        discarded_by: current.discarded_by,
        discarded_at: current.discarded_at,
      }
      await pricingService.transitionRuleVersion({
        id: input.rule_version_id,
        expected_revision: input.expected_revision,
        from_status: "draft",
        to_status: "discarded",
        actor_id: input.actor_id,
        occurred_at: input.discarded_at,
      })
      return new StepResponse(input.rule_version_id, snapshot)
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }
  },
  async (snapshot: RuleStateSnapshot, { container }) => {
    if (!snapshot) return
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.restoreRuleVersionState(snapshot)
  },
)

// A discarded draft keeps its version number and record, leaves the version
// history, and can no longer be edited, previewed or activated.
export const discardPricingDraftWorkflow = createWorkflow(
  "discard-pricing-draft",
  (input: DiscardPricingDraftInput) => {
    acquireLockStep({ key: PRICING_STATE_LOCK, timeout: 30, ttl: 60 })
    const ruleId = discardPricingRuleVersionStep(input)
    releaseLockStep({ key: PRICING_STATE_LOCK })
    return new WorkflowResponse(ruleId)
  },
)
