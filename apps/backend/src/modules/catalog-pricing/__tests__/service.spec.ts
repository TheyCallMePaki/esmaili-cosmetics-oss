import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { CATALOG_PRICING_MODULE } from ".."
import { PricingOverride } from "../models/pricing-override"
import { PricingRuleVersion } from "../models/pricing-rule-version"
import { VariantPriceSource } from "../models/variant-price-source"
import CatalogPricingModuleService from "../service"

const moduleModels = [
  PricingRuleVersion,
  PricingOverride,
  VariantPriceSource,
]

moduleIntegrationTestRunner<CatalogPricingModuleService>({
  moduleName: CATALOG_PRICING_MODULE,
  moduleModels,
  resolve: "./src/modules/catalog-pricing",
  testSuite: ({ service }) => {
    describe("CatalogPricingModuleService", () => {
      it("keeps activated versions immutable and enforces one active version", async () => {
        await expect(
          service.createPricingRuleVersions({
            version: 99,
            status: "active",
            global_margin_basis_points: 2_000,
            rounding_direction: "nearest",
            rounding_quantum_toman: 1_000,
            created_by: "user_pricing",
          }),
        ).rejects.toThrow(/state fields are managed by the transition service/i)

        const first = await service.createPricingRuleVersions({
          version: 1,
          global_margin_basis_points: 2_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 1_000,
          created_by: "user_pricing",
        })
        expect(first).toMatchObject({ status: "draft", revision: 1 })

        const revised = await service.updatePricingRuleVersions({
          id: first.id,
          global_margin_basis_points: 2_500,
        })
        expect(revised).toMatchObject({
          global_margin_basis_points: 2_500,
          revision: 2,
        })
        const firstOverride = await service.createPricingOverrides({
          pricing_rule_version_id: first.id,
          scope: "category",
          target_id: "pcat_skin",
          margin_basis_points: 2_750,
        })

        const activeFirst = await service.transitionRuleVersion({
          id: first.id,
          expected_revision: 3,
          from_status: "draft",
          to_status: "active",
          actor_id: "user_pricing",
          occurred_at: new Date("2026-09-11T08:00:00.000Z"),
        })
        expect(activeFirst).toMatchObject({
          status: "active",
          activated_by: "user_pricing",
        })

        await expect(
          service.updatePricingRuleVersions({
            id: first.id,
            global_margin_basis_points: 3_000,
          }),
        ).rejects.toThrow(/activated pricing rule versions are immutable/i)
        await expect(
          service.updatePricingOverrides({
            id: firstOverride.id,
            margin_basis_points: 3_000,
          }),
        ).rejects.toThrow(/overrides are immutable/i)
        await expect(
          service.createPricingOverrides({
            pricing_rule_version_id: first.id,
            scope: "product",
            target_id: "prod_1",
            margin_basis_points: 3_000,
          }),
        ).rejects.toThrow(/overrides are immutable/i)

        const second = await service.createPricingRuleVersions({
          version: 2,
          global_margin_basis_points: 3_000,
          rounding_direction: "up",
          rounding_quantum_toman: 500,
          created_by: "user_pricing",
        })

        await expect(
          service.transitionRuleVersion({
            id: second.id,
            expected_revision: 1,
            from_status: "draft",
            to_status: "active",
            actor_id: "user_pricing",
            occurred_at: new Date("2026-09-11T09:00:00.000Z"),
          }),
        ).rejects.toThrow()

        await service.transitionRuleVersion({
          id: first.id,
          expected_revision: 3,
          from_status: "active",
          to_status: "superseded",
          actor_id: "user_pricing",
          occurred_at: new Date("2026-09-11T09:00:00.000Z"),
        })
        const activeSecond = await service.transitionRuleVersion({
          id: second.id,
          expected_revision: 1,
          from_status: "draft",
          to_status: "active",
          actor_id: "user_pricing",
          occurred_at: new Date("2026-09-11T09:00:00.000Z"),
        })

        expect(activeSecond.status).toBe("active")
        expect(await service.listPricingRuleVersions({ status: "active" })).toEqual([
          expect.objectContaining({ id: second.id }),
        ])
      })

      it("rejects stale revisions and duplicate same-scope overrides", async () => {
        const rule = await service.createPricingRuleVersions({
          version: 3,
          global_margin_basis_points: 1_000,
          rounding_direction: "down",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })

        await service.createPricingOverrides({
          pricing_rule_version_id: rule.id,
          scope: "product",
          target_id: "prod_1",
          margin_basis_points: 1_500,
        })
        await expect(
          service.createPricingOverrides({
            pricing_rule_version_id: rule.id,
            scope: "product",
            target_id: "prod_1",
            margin_basis_points: 2_000,
          }),
        ).rejects.toThrow()

        await expect(
          service.transitionRuleVersion({
            id: rule.id,
            expected_revision: 1,
            from_status: "draft",
            to_status: "active",
            actor_id: "user_pricing",
            occurred_at: new Date("2026-09-11T10:00:00.000Z"),
          }),
        ).rejects.toThrow(/preview is stale/i)
      })

      it("does not move an override into an activated rule version", async () => {
        const draft = await service.createPricingRuleVersions({
          version: 5,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })
        const active = await service.createPricingRuleVersions({
          version: 6,
          global_margin_basis_points: 1_500,
          rounding_direction: "nearest",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })
        await service.transitionRuleVersion({
          id: active.id,
          expected_revision: 1,
          from_status: "draft",
          to_status: "active",
          actor_id: "user_pricing",
          occurred_at: new Date("2026-09-11T10:30:00.000Z"),
        })
        const override = await service.createPricingOverrides({
          pricing_rule_version_id: draft.id,
          scope: "product",
          target_id: "prod_move_guard",
          margin_basis_points: 1_750,
        })

        await expect(
          service.updatePricingOverrides({
            id: override.id,
            pricing_rule_version_id: active.id,
          }),
        ).rejects.toThrow(/overrides are immutable/i)
        expect(await service.retrievePricingOverride(override.id)).toMatchObject({
          pricing_rule_version_id: draft.id,
        })
      })

      it("revises a current draft in one revision step and refuses any other rule", async () => {
        const rule = await service.createPricingRuleVersions({
          version: 7,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })
        await service.createPricingOverrides({
          pricing_rule_version_id: rule.id,
          scope: "product",
          target_id: "prod_old",
          margin_basis_points: 500,
        })

        const revised = await service.reviseDraftRuleVersion({
          id: rule.id,
          expected_revision: 2,
          global_margin_basis_points: 3_000,
          rounding_direction: "up",
          rounding_quantum_toman: 500,
          overrides: [
            { scope: "category", target_id: "pcat_new", margin_basis_points: 1_250 },
          ],
        })
        expect(revised).toMatchObject({
          id: rule.id,
          version: 7,
          status: "draft",
          revision: 3,
          global_margin_basis_points: 3_000,
          rounding_direction: "up",
          rounding_quantum_toman: 500,
        })
        const overridesNow = await service.listPricingOverrides({
          pricing_rule_version_id: rule.id,
        })
        expect(overridesNow).toEqual([
          expect.objectContaining({
            scope: "category",
            target_id: "pcat_new",
            margin_basis_points: 1_250,
          }),
        ])

        const sameEdit = {
          id: rule.id,
          global_margin_basis_points: 9_000,
          rounding_direction: "down" as const,
          rounding_quantum_toman: 1_000,
          overrides: [],
        }
        await expect(
          service.reviseDraftRuleVersion({ ...sameEdit, expected_revision: 2 }),
        ).rejects.toThrow(/stale/i)

        await service.transitionRuleVersion({
          id: rule.id,
          expected_revision: 3,
          from_status: "draft",
          to_status: "active",
          actor_id: "user_pricing",
          occurred_at: new Date("2026-10-01T08:00:00.000Z"),
        })
        await expect(
          service.reviseDraftRuleVersion({ ...sameEdit, expected_revision: 3 }),
        ).rejects.toThrow(/no longer a draft/i)
        expect(await service.retrievePricingRuleVersion(rule.id)).toMatchObject({
          revision: 3,
          global_margin_basis_points: 3_000,
        })
        expect(
          await service.listPricingOverrides({ pricing_rule_version_id: rule.id }),
        ).toEqual([expect.objectContaining({ id: overridesNow[0].id })])
      })

      it("leaves a draft exactly as it was when an edit fails part-way", async () => {
        const rule = await service.createPricingRuleVersions({
          version: 9,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })
        const kept = await service.createPricingOverrides({
          pricing_rule_version_id: rule.id,
          scope: "product",
          target_id: "prod_kept",
          margin_basis_points: 700,
        })

        // The old override is removed before the new ones are written; the
        // database refuses the negative margin, so the removal must roll back.
        await expect(
          service.reviseDraftRuleVersion({
            id: rule.id,
            expected_revision: 2,
            global_margin_basis_points: 4_000,
            rounding_direction: "down",
            rounding_quantum_toman: 100,
            overrides: [
              { scope: "product", target_id: "prod_bad", margin_basis_points: -1 },
            ],
          }),
        ).rejects.toThrow()

        expect(await service.retrievePricingRuleVersion(rule.id)).toMatchObject({
          status: "draft",
          revision: 2,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
        })
        expect(
          await service.listPricingOverrides({ pricing_rule_version_id: rule.id }),
        ).toEqual([expect.objectContaining({ id: kept.id, margin_basis_points: 700 })])
      })

      it("discards only a current draft and records who discarded it", async () => {
        await expect(
          service.createPricingRuleVersions({
            version: 98,
            discarded_by: "user_forged",
            global_margin_basis_points: 1_000,
            rounding_direction: "nearest",
            rounding_quantum_toman: 100,
            created_by: "user_pricing",
          }),
        ).rejects.toThrow(/state fields are managed by the transition service/i)

        const rule = await service.createPricingRuleVersions({
          version: 8,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })
        const discard = {
          id: rule.id,
          from_status: "draft" as const,
          to_status: "discarded" as const,
          actor_id: "user_discarder",
          occurred_at: "2026-10-01T09:30:00.000Z",
        }
        await expect(
          service.transitionRuleVersion({ ...discard, expected_revision: 2 }),
        ).rejects.toThrow(/stale/i)

        const discarded = await service.transitionRuleVersion({
          ...discard,
          expected_revision: 1,
        })
        expect(discarded).toMatchObject({
          status: "discarded",
          revision: 1,
          discarded_by: "user_discarder",
          discarded_at: new Date("2026-10-01T09:30:00.000Z"),
          activated_by: null,
          activated_at: null,
        })

        await expect(
          service.transitionRuleVersion({ ...discard, expected_revision: 1 }),
        ).rejects.toThrow(/must be draft/i)
        await expect(
          service.transitionRuleVersion({
            ...discard,
            expected_revision: 1,
            to_status: "active",
          }),
        ).rejects.toThrow(/must be draft/i)
        await expect(
          service.updatePricingRuleVersions({
            id: rule.id,
            discarded_by: null,
          }),
        ).rejects.toThrow(/transition service/i)
      })

      it("writes a new draft's first overrides at revision 1, and only a new draft's", async () => {
        const rule = await service.createPricingRuleVersions({
          version: 10,
          global_margin_basis_points: 1_000,
          rounding_direction: "nearest",
          rounding_quantum_toman: 100,
          created_by: "user_pricing",
        })
        await service.createInitialPricingOverrides(rule.id, [
          { scope: "product", target_id: "prod_first", margin_basis_points: 900 },
        ])
        expect(await service.retrievePricingRuleVersion(rule.id)).toMatchObject({
          revision: 1,
        })
        await expect(
          service.createInitialPricingOverrides(rule.id, [
            { scope: "product", target_id: "prod_second", margin_basis_points: 1 },
          ]),
        ).rejects.toThrow(/new draft only/i)
        expect(
          await service.listPricingOverrides({ pricing_rule_version_id: rule.id }),
        ).toEqual([expect.objectContaining({ target_id: "prod_first" })])
      })

      it("retains imported and computed Toman facts by stable SKU", async () => {
        const rule = await service.createPricingRuleVersions({
          version: 4,
          global_margin_basis_points: 2_500,
          rounding_direction: "nearest",
          rounding_quantum_toman: 1_000,
          created_by: "user_pricing",
        })
        const source = await service.createVariantPriceSources({
          stable_sku: "  ardene-cream-50  ",
          product_id: "prod_1",
          product_variant_id: "variant_1",
          imported_value_toman: 100_000,
          selling_price_toman: 125_000,
          source_import_row_id: "improw_1",
          pricing_rule_version_id: rule.id,
        })

        expect(source).toMatchObject({
          stable_sku: "ARDENE-CREAM-50",
          imported_value_toman: 100_000,
          selling_price_toman: 125_000,
          source_import_row_id: "improw_1",
          pricing_rule_version_id: rule.id,
        })

        await expect(
          service.createVariantPriceSources({
            stable_sku: "ARDENE-CREAM-50",
            product_id: "prod_2",
            product_variant_id: "variant_2",
            imported_value_toman: 110_000,
            source_import_row_id: "improw_2",
          }),
        ).rejects.toThrow()
      })
    })
  },
})

jest.setTimeout(300_000)
