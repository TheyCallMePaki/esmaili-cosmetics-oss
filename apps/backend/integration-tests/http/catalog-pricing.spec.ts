import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { upsertVariantPricesWorkflow } from "@medusajs/medusa/core-flows"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { CATALOG_PRICING_MODULE } from "../../src/modules/catalog-pricing"
import type CatalogPricingModuleService from "../../src/modules/catalog-pricing/service"
import { activatePricingWorkflow } from "../../src/workflows/catalog-pricing/activate-pricing"
import { previewRepricingWorkflow } from "../../src/workflows/catalog-pricing/preview-repricing"

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("catalog pricing workflows", () => {
      it("previews without writes and activates retained Toman plus Medusa IRR atomically", async () => {
        const container = getContainer()
        const productService = container.resolve(Modules.PRODUCT)
        const pricingService = container.resolve(Modules.PRICING)
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const catalogPricingService =
          container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)

        const product = await productService.createProducts({
          title: "Pricing workflow product",
          handle: "pricing-workflow-product",
          status: "draft",
        })
        const variant = await productService.createProductVariants({
          product_id: product.id,
          title: "Default",
          sku: "PRICE-WORKFLOW-1",
          manage_inventory: false,
        })
        await upsertVariantPricesWorkflow(container).run({
          input: {
            variantPrices: [
              {
                variant_id: variant.id,
                product_id: product.id,
                prices: [{ amount: 500_000, currency_code: "irr" }],
              },
            ],
            previousVariantIds: [],
          },
        })

        const rule = await catalogPricingService.createPricingRuleVersions({
          version: 1,
          global_margin_basis_points: 2_500,
          rounding_direction: "nearest",
          rounding_quantum_toman: 1_000,
          created_by: "user_pricing",
        })
        const source = await catalogPricingService.createVariantPriceSources({
          stable_sku: "PRICE-WORKFLOW-1",
          product_id: product.id,
          product_variant_id: variant.id,
          imported_value_toman: 100_000,
          source_import_row_id: "improw_workflow_1",
        })

        const { result: preview } = await previewRepricingWorkflow(container).run({
          input: {
            rule_version_id: rule.id,
            expected_revision: 1,
          },
        })

        expect(preview).toEqual({
          ruleVersionId: rule.id,
          ruleRevision: 1,
          affectedCount: 1,
          lines: [
            expect.objectContaining({
              sourceId: source.id,
              stableSku: "PRICE-WORKFLOW-1",
              oldSellingPriceToman: null,
              newSellingPriceToman: 125_000,
              projectionIrr: 1_250_000,
              resolvedRuleSource: {
                scope: "global",
                marginBasisPoints: 2_500,
              },
            }),
          ],
        })
        expect(
          await catalogPricingService.retrieveVariantPriceSource(source.id),
        ).toMatchObject({
          selling_price_toman: null,
          pricing_rule_version_id: null,
        })
        expect(
          await catalogPricingService.retrievePricingRuleVersion(rule.id),
        ).toMatchObject({ status: "draft" })

        const { result: activated } = await activatePricingWorkflow(container).run({
          input: {
            rule_version_id: rule.id,
            expected_revision: preview.ruleRevision,
            actor_id: "user_pricing",
            activated_at: new Date("2026-09-11T11:00:00.000Z"),
            audit_event: {
              action: "catalog.pricing.activate",
              target_type: "pricing_rule_version",
              target_id: rule.id,
            },
          },
        })

        expect(activated).toMatchObject({
          affectedCount: 1,
          auditEvent: {
            actorId: "user_pricing",
            action: "catalog.pricing.activate",
            targetType: "pricing_rule_version",
            targetId: rule.id,
          },
        })
        expect(
          await catalogPricingService.retrieveVariantPriceSource(source.id),
        ).toMatchObject({
          selling_price_toman: 125_000,
          pricing_rule_version_id: rule.id,
        })
        expect(
          await catalogPricingService.retrievePricingRuleVersion(rule.id),
        ).toMatchObject({
          status: "active",
          activated_by: "user_pricing",
        })

        const { data: links } = await query.graph({
          entity: "product_variant_price_set",
          fields: ["variant_id", "price_set_id"],
          filters: { variant_id: variant.id },
        })
        const priceSet = await pricingService.retrievePriceSet(
          links[0].price_set_id,
          { relations: ["prices"] },
        )
        expect(priceSet.prices).toEqual([
          expect.objectContaining({
            amount: 1_250_000,
            currency_code: "irr",
          }),
        ])
      })

      it("rejects a missing Medusa variant before any pricing state changes", async () => {
        const container = getContainer()
        const productService = container.resolve(Modules.PRODUCT)
        const catalogPricingService =
          container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)

        const product = await productService.createProducts({
          title: "Pricing compensation product",
          handle: "pricing-compensation-product",
          status: "draft",
        })
        const previousRule = await catalogPricingService.createPricingRuleVersions({
          version: 1,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 1_000,
          created_by: "user_pricing",
        })
        await catalogPricingService.transitionRuleVersion({
          id: previousRule.id,
          expected_revision: 1,
          from_status: "draft",
          to_status: "active",
          actor_id: "user_pricing",
          occurred_at: new Date("2026-09-11T10:00:00.000Z"),
        })
        const draftRule = await catalogPricingService.createPricingRuleVersions({
          version: 2,
          global_margin_basis_points: 2_500,
          rounding_direction: "nearest",
          rounding_quantum_toman: 1_000,
          created_by: "user_pricing",
        })
        const source = await catalogPricingService.createVariantPriceSources({
          stable_sku: "PRICE-MISSING-VARIANT",
          product_id: product.id,
          product_variant_id: "variant_missing",
          imported_value_toman: 100_000,
          source_import_row_id: "improw_missing_variant",
        })

        const failedActivation = await activatePricingWorkflow(container).run({
          throwOnError: false,
          input: {
            rule_version_id: draftRule.id,
            expected_revision: 1,
            actor_id: "user_pricing",
            activated_at: new Date("2026-09-11T11:00:00.000Z"),
            audit_event: {
              action: "catalog.pricing.activate",
              target_type: "pricing_rule_version",
              target_id: draftRule.id,
            },
          },
        })

        expect(failedActivation.result).toBeUndefined()
        expect(failedActivation.errors).toEqual([
          expect.objectContaining({
            error: expect.objectContaining({
              message: expect.stringMatching(/variant.*not found/i),
            }),
          }),
        ])

        expect(
          await catalogPricingService.retrievePricingRuleVersion(previousRule.id),
        ).toMatchObject({ status: "active", superseded_at: null })
        expect(
          await catalogPricingService.retrievePricingRuleVersion(draftRule.id),
        ).toMatchObject({
          status: "draft",
          activated_by: null,
          activated_at: null,
        })
        expect(
          await catalogPricingService.retrieveVariantPriceSource(source.id),
        ).toMatchObject({
          selling_price_toman: null,
          pricing_rule_version_id: null,
        })
      })
    })
  },
})

jest.setTimeout(300_000)
