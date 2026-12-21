import {
  acquireLockStep,
  releaseLockStep,
  upsertVariantPricesWorkflow,
} from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import { recordPricingActivationAuditStep } from "./audit"
import { refusePricing, rethrowCatalogPricingWorkflowError } from "./errors"
import { PRICING_STATE_LOCK } from "./locks"
import {
  buildRepricingPreviewStep,
  type RepricingPreview,
} from "./preview-repricing"

export type PricingAuditEventInput = {
  action: "catalog.pricing.activate"
  target_type: "pricing_rule_version"
  target_id: string
}

export type ActivatePricingInput = {
  rule_version_id: string
  expected_revision: number
  actor_id: string
  activated_at: Date | string
  audit_event: PricingAuditEventInput
}

type RuleStateSnapshot = {
  id: string
  revision: number
  status: "draft" | "active" | "superseded"
  activated_by: string | null
  activated_at: Date | null
  superseded_at: Date | null
}

type SourceStateSnapshot = {
  id: string
  selling_price_toman: number | null
  pricing_rule_version_id: string | null
}

const validatePricingAuditEventStep = createStep(
  "validate-pricing-audit-event",
  async (input: ActivatePricingInput) => {
    if (!input.actor_id) {
      refusePricing(
        MedusaError.Types.INVALID_DATA,
        "Pricing activation requires an actor ID",
      )
    }
    if (
      input.audit_event.action !== "catalog.pricing.activate" ||
      input.audit_event.target_type !== "pricing_rule_version" ||
      input.audit_event.target_id !== input.rule_version_id
    ) {
      refusePricing(
        MedusaError.Types.INVALID_DATA,
        "Pricing activation audit target must match the rule version",
      )
    }

    return new StepResponse({
      actorId: input.actor_id,
      action: input.audit_event.action,
      targetType: input.audit_event.target_type,
      targetId: input.audit_event.target_id,
      occurredAt: input.activated_at,
    })
  },
)

const supersedeActivePricingRuleStep = createStep(
  "supersede-active-pricing-rule",
  async (input: ActivatePricingInput, { container }) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    const [active] = (await pricingService.listPricingRuleVersions({
      status: "active",
    })) as RuleStateSnapshot[]

    if (!active) {
      return new StepResponse(null, null)
    }
    if (active.id === input.rule_version_id) {
      refusePricing(
        MedusaError.Types.CONFLICT,
        "Pricing rule is already active",
      )
    }

    try {
      await pricingService.transitionRuleVersion({
        id: active.id,
        expected_revision: active.revision,
        from_status: "active",
        to_status: "superseded",
        actor_id: input.actor_id,
        occurred_at: input.activated_at,
      })
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }

    return new StepResponse(active.id, active)
  },
  async (snapshot: RuleStateSnapshot | null, { container }) => {
    if (!snapshot) return
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.restoreRuleVersionState(snapshot)
  },
)

const activateDraftPricingRuleStep = createStep(
  "activate-draft-pricing-rule",
  async (input: ActivatePricingInput, { container }) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    try {
      const current = (await pricingService.retrievePricingRuleVersion(
        input.rule_version_id,
      )) as RuleStateSnapshot

      const activated = await pricingService.transitionRuleVersion({
        id: input.rule_version_id,
        expected_revision: input.expected_revision,
        from_status: "draft",
        to_status: "active",
        actor_id: input.actor_id,
        occurred_at: input.activated_at,
      })

      return new StepResponse(activated.id, current)
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }
  },
  async (snapshot: RuleStateSnapshot, { container }) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.restoreRuleVersionState(snapshot)
  },
)

const updateVariantPriceSourcesStep = createStep(
  "update-variant-price-sources",
  async (
    input: { rule_version_id: string; preview: RepricingPreview },
    { container },
  ) => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    const snapshots = await Promise.all(
      input.preview.lines.map(async (line): Promise<SourceStateSnapshot> => {
        const source = await pricingService.retrieveVariantPriceSource(line.sourceId)
        return {
          id: source.id,
          selling_price_toman:
            source.selling_price_toman === null
              ? null
              : Number(source.selling_price_toman),
          pricing_rule_version_id: source.pricing_rule_version_id ?? null,
        }
      }),
    )

    if (input.preview.lines.length) {
      await pricingService.updateVariantPriceSources(
        input.preview.lines.map((line) => ({
          id: line.sourceId,
          selling_price_toman: line.newSellingPriceToman,
          pricing_rule_version_id: input.rule_version_id,
        })),
      )
    }

    return new StepResponse(input.preview.lines.length, snapshots)
  },
  async (snapshots: SourceStateSnapshot[], { container }) => {
    if (!snapshots.length) return
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    await pricingService.updateVariantPriceSources(snapshots)
  },
)

const findExistingVariantPriceLinksStep = createStep(
  "find-existing-variant-price-links",
  async (preview: RepricingPreview, { container }) => {
    if (!preview.lines.length) return new StepResponse<string[]>([])
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product_variant_price_set",
      fields: ["variant_id"],
      filters: {
        variant_id: preview.lines.map((line) => line.productVariantId),
      },
    })

    return new StepResponse(
      data.map((link: { variant_id: string }) => link.variant_id),
    )
  },
)

export const activatePricingWorkflow = createWorkflow(
  "activate-pricing",
  (input: ActivatePricingInput) => {
    // One activation at a time: each supersedes whichever rule is active.
    acquireLockStep({
      key: PRICING_STATE_LOCK,
      timeout: 30,
      ttl: 120,
    })
    const auditEvent = validatePricingAuditEventStep(input)
    const preview = buildRepricingPreviewStep({
      rule_version_id: input.rule_version_id,
      expected_revision: input.expected_revision,
    })
    const existingPriceVariantIds = findExistingVariantPriceLinksStep(preview)

    const supersededRuleId = supersedeActivePricingRuleStep(input)
    activateDraftPricingRuleStep(input)
    updateVariantPriceSourcesStep({
      rule_version_id: input.rule_version_id,
      preview,
    })

    const corePricingInput = transform(
      { preview, existingPriceVariantIds },
      (data) => ({
        variantPrices: data.preview.lines.map((line) => ({
          variant_id: line.productVariantId,
          product_id: line.productId,
          prices: [
            {
              amount: line.projectionIrr,
              currency_code: "irr",
            },
          ],
        })),
        previousVariantIds: data.existingPriceVariantIds,
      }),
    )
    upsertVariantPricesWorkflow.runAsStep({ input: corePricingInput })

    const auditInput = transform(
      { input, preview, supersededRuleId },
      (data) => ({
        actor_id: data.input.actor_id,
        occurred_at: data.input.activated_at,
        rule_version_id: data.input.rule_version_id,
        before_identifiers: {
          status: "draft",
          revision: data.input.expected_revision,
          superseded_rule_version_id: data.supersededRuleId ?? null,
        },
        after_identifiers: {
          status: "active",
          revision: data.preview.ruleRevision,
          affected_count: data.preview.affectedCount,
        },
        idempotency_key: `catalog.pricing.activate:${data.input.rule_version_id}:${data.preview.ruleRevision}`,
      }),
    )
    const auditEventId = recordPricingActivationAuditStep(auditInput)
    releaseLockStep({ key: PRICING_STATE_LOCK })

    const output = transform({ preview, auditEvent, auditEventId }, (data) => {
      if (!data.preview) return undefined

      return {
        ruleVersionId: data.preview.ruleVersionId,
        ruleRevision: data.preview.ruleRevision,
        affectedCount: data.preview.affectedCount,
        lines: data.preview.lines,
        auditEvent: data.auditEvent,
        auditEventId: data.auditEventId,
      }
    })

    return new WorkflowResponse(output)
  },
)
