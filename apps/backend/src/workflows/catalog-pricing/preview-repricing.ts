import { asToman, normalizeSku } from "@esmaili/catalog-domain"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  calculateCatalogPrice,
  type ResolvedPricingRuleSource,
} from "../../lib/catalog-pricing/engine"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import { refusePricing, rethrowCatalogPricingWorkflowError } from "./errors"

export type PreviewRepricingInput = {
  rule_version_id: string
  expected_revision: number
}

export type RepricingPreviewLine = {
  sourceId: string
  stableSku: string
  productId: string
  productVariantId: string
  importedValueToman: number
  oldSellingPriceToman: number | null
  newSellingPriceToman: number
  projectionIrr: number
  resolvedRuleSource: ResolvedPricingRuleSource
}

export type RepricingPreview = {
  ruleVersionId: string
  ruleRevision: number
  affectedCount: number
  lines: RepricingPreviewLine[]
}

type StoredPricingOverride = {
  scope: "product" | "category"
  target_id: string
  margin_basis_points: number
}

type StoredPricingRule = {
  id: string
  revision: number
  status: "draft" | "active" | "superseded" | "discarded"
  global_margin_basis_points: number
  rounding_direction: "up" | "down" | "nearest"
  rounding_quantum_toman: number
  overrides: StoredPricingOverride[]
}

type StoredVariantPriceSource = {
  id: string
  stable_sku: string
  product_id: string
  product_variant_id: string
  imported_value_toman: number
  selling_price_toman: number | null
}

const priceSource = (
  source: StoredVariantPriceSource,
  rule: StoredPricingRule,
  categoryIds: string[],
) => {
  try {
    return calculateCatalogPrice(
      asToman(Number(source.imported_value_toman)),
      {
        globalMarginBasisPoints: rule.global_margin_basis_points,
        roundingDirection: rule.rounding_direction,
        roundingQuantumToman: Number(rule.rounding_quantum_toman),
        overrides: rule.overrides.map((override) => ({
          scope: override.scope,
          targetId: override.target_id,
          marginBasisPoints: override.margin_basis_points,
        })),
      },
      { productId: source.product_id, categoryIds },
    )
  } catch (error) {
    // The engine is pure: anything it throws is a rule the operator must
    // change, such as two overridden categories on one product.
    return refusePricing(
      MedusaError.Types.INVALID_DATA,
      `Pricing rule cannot price ${source.stable_sku}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }
}

export const buildRepricingPreviewStep = createStep(
  "build-repricing-preview",
  async (input: PreviewRepricingInput, { container }) => {
    try {
      const pricingService =
        container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
      const productService = container.resolve(Modules.PRODUCT)
      const rule = (await pricingService.retrievePricingRuleVersion(
        input.rule_version_id,
        { relations: ["overrides"] },
      )) as StoredPricingRule

      if (rule.status !== "draft") {
        refusePricing(
          MedusaError.Types.CONFLICT,
          "Only a draft pricing rule version can be previewed",
        )
      }
      if (rule.revision !== input.expected_revision) {
        refusePricing(
          MedusaError.Types.CONFLICT,
          "Pricing preview is stale; preview the current rule revision again",
        )
      }

      const sources = (await pricingService.listVariantPriceSources()) as
        StoredVariantPriceSource[]
      sources.sort((left, right) => left.stable_sku.localeCompare(right.stable_sku))

      const sourceRecords = await Promise.all(
        sources.map(async (source) => ({
          source,
          product: await productService.retrieveProduct(source.product_id, {
            relations: ["categories"],
          }),
          variant: await productService.retrieveProductVariant(
            source.product_variant_id,
          ),
        })),
      )
      const lines = sourceRecords.map(
        ({ source, product, variant }): RepricingPreviewLine => {
          if (
            variant.product_id !== source.product_id ||
            !variant.sku ||
            normalizeSku(variant.sku) !== normalizeSku(source.stable_sku)
          ) {
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              `Pricing source ${source.stable_sku} does not match its Medusa product variant`,
            )
          }
          const calculation = priceSource(
            source,
            rule,
            (product.categories ?? []).map((category) => category.id),
          )

          return {
            sourceId: source.id,
            stableSku: source.stable_sku,
            productId: source.product_id,
            productVariantId: source.product_variant_id,
            importedValueToman: Number(source.imported_value_toman),
            oldSellingPriceToman:
              source.selling_price_toman === null
                ? null
                : Number(source.selling_price_toman),
            newSellingPriceToman: calculation.sellingPriceToman,
            projectionIrr: calculation.projectionIrr,
            resolvedRuleSource: calculation.resolvedRuleSource,
          }
        },
      )

      const preview: RepricingPreview = {
        ruleVersionId: rule.id,
        ruleRevision: rule.revision,
        affectedCount: lines.length,
        lines,
      }

      return new StepResponse(preview)
    } catch (error) {
      rethrowCatalogPricingWorkflowError(error)
    }
  },
)

export const previewRepricingWorkflow = createWorkflow(
  "preview-repricing",
  (input: PreviewRepricingInput) => {
    const preview = buildRepricingPreviewStep(input)
    return new WorkflowResponse(preview)
  },
)
