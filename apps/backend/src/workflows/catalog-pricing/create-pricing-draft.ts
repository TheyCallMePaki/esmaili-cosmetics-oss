import {
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import { refusePricing, rethrowCatalogPricingWorkflowError } from "./errors"
import { PRICING_DRAFT_LOCK } from "./locks"

export type PricingDraftOverrideInput = {
  scope: "product" | "category"
  target_id: string
  margin_basis_points: number
}

export type CreatePricingDraftInput = {
  global_margin_basis_points: number
  rounding_direction: "up" | "down" | "nearest"
  rounding_quantum_toman: number
  overrides: PricingDraftOverrideInput[]
  actor_id: string
}

export const requirePricingOverrideTargetsStep = createStep(
  "require-pricing-override-targets",
  async (
    input: { overrides: PricingDraftOverrideInput[] },
    { container },
  ) => {
    const productService = container.resolve(Modules.PRODUCT)
    const idsFor = (scope: PricingDraftOverrideInput["scope"]) =>
      input.overrides
        .filter((override) => override.scope === scope)
        .map((override) => override.target_id)
    const productIds = idsFor("product")
    const categoryIds = idsFor("category")

    const found = new Set<string>()
    if (productIds.length) {
      const products = await productService.listProducts(
        { id: productIds },
        { select: ["id"] },
      )
      for (const product of products) found.add(product.id)
    }
    if (categoryIds.length) {
      const categories = await productService.listProductCategories(
        { id: categoryIds },
        { select: ["id"] },
      )
      for (const category of categories) found.add(category.id)
    }

    const missing = [...productIds, ...categoryIds].filter((id) => !found.has(id))
    if (missing.length) {
      refusePricing(
        MedusaError.Types.INVALID_DATA,
        `Pricing override target was not found: ${missing.join(", ")}`,
      )
    }
    return new StepResponse(true)
  },
)

const createPricingRuleVersionStep = createStep(
  "create-pricing-rule-version",
  async (input: CreatePricingDraftInput, { container }) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    try {
      const [latest] = await pricingService.listPricingRuleVersions(
        {},
        { select: ["version"], order: { version: "DESC" }, take: 1 },
      )
      const rule = await pricingService.createPricingRuleVersions({
        version: (latest?.version ?? 0) + 1,
        global_margin_basis_points: input.global_margin_basis_points,
        rounding_direction: input.rounding_direction,
        rounding_quantum_toman: input.rounding_quantum_toman,
        created_by: input.actor_id,
      })
      return new StepResponse(rule.id, rule.id)
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }
  },
  async (ruleId: string, { container }) => {
    if (!ruleId) return
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.deletePricingRuleVersions(ruleId)
  },
)

const createPricingOverridesStep = createStep(
  "create-pricing-overrides",
  async (
    input: { rule_version_id: string; overrides: PricingDraftOverrideInput[] },
    { container },
  ) => {
    if (!input.overrides.length) return new StepResponse<string[]>([], [])
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    try {
      const created = await pricingService.createInitialPricingOverrides(
        input.rule_version_id,
        input.overrides,
      )
      const ids = created.map((override: { id: string }) => override.id)
      return new StepResponse(ids, ids)
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }
  },
  async (overrideIds: string[], { container }) => {
    if (!overrideIds?.length) return
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.deletePricingOverrides(overrideIds)
  },
)

export const createPricingDraftWorkflow = createWorkflow(
  "create-pricing-draft",
  (input: CreatePricingDraftInput) => {
    acquireLockStep({ key: PRICING_DRAFT_LOCK, timeout: 30, ttl: 60 })
    requirePricingOverrideTargetsStep(input)
    const ruleId = createPricingRuleVersionStep(input)
    const overridesInput = transform({ input, ruleId }, (data) => ({
      rule_version_id: data.ruleId,
      overrides: data.input.overrides,
    }))
    createPricingOverridesStep(overridesInput)
    releaseLockStep({ key: PRICING_DRAFT_LOCK })
    return new WorkflowResponse(ruleId)
  },
)
