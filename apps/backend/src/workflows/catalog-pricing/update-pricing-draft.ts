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
import type { DraftRuleVersionSnapshot } from "../../modules/catalog-pricing/service"
import {
  type PricingDraftOverrideInput,
  requirePricingOverrideTargetsStep,
} from "./create-pricing-draft"
import { rethrowCatalogPricingWorkflowError } from "./errors"
import { PRICING_STATE_LOCK } from "./locks"

export type UpdatePricingDraftInput = {
  rule_version_id: string
  expected_revision: number
  global_margin_basis_points: number
  rounding_direction: "up" | "down" | "nearest"
  rounding_quantum_toman: number
  overrides: PricingDraftOverrideInput[]
}

const revisePricingRuleVersionStep = createStep(
  "revise-pricing-rule-version",
  async (input: UpdatePricingDraftInput, { container }) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    try {
      const snapshot = await pricingService.snapshotDraftRuleVersion(
        input.rule_version_id,
        input.expected_revision,
      )
      await pricingService.reviseDraftRuleVersion({
        id: input.rule_version_id,
        expected_revision: input.expected_revision,
        global_margin_basis_points: input.global_margin_basis_points,
        rounding_direction: input.rounding_direction,
        rounding_quantum_toman: input.rounding_quantum_toman,
        overrides: input.overrides,
      })
      return new StepResponse(input.rule_version_id, snapshot)
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }
  },
  async (snapshot: DraftRuleVersionSnapshot, { container }) => {
    if (!snapshot) return
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.restoreDraftRuleVersion(snapshot)
  },
)

// An edit replaces a draft's settings and overrides. Only a draft at the
// revision the operator saw can change; anything else is a 409.
export const updatePricingDraftWorkflow = createWorkflow(
  "update-pricing-draft",
  (input: UpdatePricingDraftInput) => {
    acquireLockStep({ key: PRICING_STATE_LOCK, timeout: 30, ttl: 60 })
    requirePricingOverrideTargetsStep(input)
    const ruleId = revisePricingRuleVersionStep(input)
    releaseLockStep({ key: PRICING_STATE_LOCK })
    return new WorkflowResponse(ruleId)
  },
)
