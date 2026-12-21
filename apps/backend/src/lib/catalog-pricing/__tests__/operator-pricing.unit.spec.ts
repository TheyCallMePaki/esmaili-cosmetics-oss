import { toOperatorPricingPreview, toOperatorPricingRule } from "../operator-pricing"

describe("operator pricing views", () => {
  it("shows a rule version with integer Toman and named override targets", () => {
    const rule = toOperatorPricingRule(
      {
        id: "prule_1",
        version: 2,
        revision: 3,
        status: "draft",
        global_margin_basis_points: 2_500,
        rounding_direction: "nearest",
        rounding_quantum_toman: "1000",
        created_by: "user_1",
        created_at: new Date("2026-10-01T08:00:00.000Z"),
        activated_by: null,
        activated_at: null,
        superseded_at: null,
        discarded_by: null,
        discarded_at: null,
        overrides: [
          { id: "prover_2", scope: "category", target_id: "pcat_1", margin_basis_points: 1_500 },
          { id: "prover_1", scope: "product", target_id: "prod_1", margin_basis_points: 1_000 },
          { id: "prover_3", scope: "product", target_id: "prod_gone", margin_basis_points: 0 },
        ],
      },
      new Map([
        ["prod_1", "کرم آبرسان"],
        ["pcat_1", "مراقبت پوست"],
      ]),
    )

    expect(rule).toEqual({
      id: "prule_1",
      version: 2,
      revision: 3,
      status: "draft",
      global_margin_basis_points: 2_500,
      rounding_direction: "nearest",
      rounding_quantum_toman: 1_000,
      created_by: "user_1",
      created_at: "2026-10-01T08:00:00.000Z",
      activated_by: null,
      activated_at: null,
      superseded_at: null,
      discarded_by: null,
      discarded_at: null,
      overrides: [
        { id: "prover_1", scope: "product", target_id: "prod_1", target_title: "کرم آبرسان", margin_basis_points: 1_000 },
        { id: "prover_3", scope: "product", target_id: "prod_gone", target_title: null, margin_basis_points: 0 },
        { id: "prover_2", scope: "category", target_id: "pcat_1", target_title: "مراقبت پوست", margin_basis_points: 1_500 },
      ],
    })
  })

  it("shows who discarded a draft and when", () => {
    expect(
      toOperatorPricingRule(
        {
          id: "prule_2",
          version: 3,
          revision: 1,
          status: "discarded",
          global_margin_basis_points: 1_000,
          rounding_direction: "up",
          rounding_quantum_toman: 500,
          created_by: "user_1",
          created_at: "2026-10-01T08:00:00.000Z",
          activated_by: null,
          activated_at: null,
          superseded_at: null,
          discarded_by: "user_2",
          discarded_at: new Date("2026-10-01T09:30:00.000Z"),
          overrides: [],
        },
        new Map(),
      ),
    ).toMatchObject({
      status: "discarded",
      discarded_by: "user_2",
      discarded_at: "2026-10-01T09:30:00.000Z",
      overrides: [],
    })
  })

  it("names products, shows the imported price, counts real changes and never carries IRR or source IDs", () => {
    const preview = toOperatorPricingPreview(
      {
        ruleVersionId: "prule_1",
        ruleRevision: 3,
        affectedCount: 3,
        lines: [
          {
            sourceId: "vprice_1",
            stableSku: "SKU-1",
            productId: "prod_1",
            productVariantId: "variant_1",
            importedValueToman: 100_000,
            oldSellingPriceToman: 120_000,
            newSellingPriceToman: 125_000,
            projectionIrr: 1_250_000,
            resolvedRuleSource: { scope: "global", marginBasisPoints: 2_500 },
          },
          {
            sourceId: "vprice_2",
            stableSku: "SKU-2",
            productId: "prod_2",
            productVariantId: "variant_2",
            importedValueToman: 40_000,
            oldSellingPriceToman: 50_000,
            newSellingPriceToman: 50_000,
            projectionIrr: 500_000,
            resolvedRuleSource: { scope: "product", targetId: "prod_2", marginBasisPoints: 0 },
          },
          {
            sourceId: "vprice_3",
            stableSku: "SKU-3",
            productId: "prod_3",
            productVariantId: "variant_3",
            importedValueToman: 64_000,
            oldSellingPriceToman: null,
            newSellingPriceToman: 80_000,
            projectionIrr: 800_000,
            resolvedRuleSource: { scope: "category", targetId: "pcat_1", marginBasisPoints: 1_500 },
          },
        ],
      },
      new Map([
        ["prod_1", "کرم"],
        ["prod_2", "سرم"],
      ]),
      new Map([
        ["variant_1", "۵۰ میل"],
        ["variant_3", "۱۰۰ میل"],
      ]),
    )

    expect(preview).toEqual({
      rule_version_id: "prule_1",
      rule_revision: 3,
      affected_count: 3,
      changed_count: 2,
      lines: [
        {
          stable_sku: "SKU-1",
          product_id: "prod_1",
          product_title: "کرم",
          variant_id: "variant_1",
          variant_title: "۵۰ میل",
          imported_value_toman: 100_000,
          old_selling_price_toman: 120_000,
          new_selling_price_toman: 125_000,
          rule_source: { scope: "global", target_id: null, margin_basis_points: 2_500 },
        },
        {
          stable_sku: "SKU-2",
          product_id: "prod_2",
          product_title: "سرم",
          variant_id: "variant_2",
          variant_title: null,
          imported_value_toman: 40_000,
          old_selling_price_toman: 50_000,
          new_selling_price_toman: 50_000,
          rule_source: { scope: "product", target_id: "prod_2", margin_basis_points: 0 },
        },
        {
          stable_sku: "SKU-3",
          product_id: "prod_3",
          product_title: null,
          variant_id: "variant_3",
          variant_title: "۱۰۰ میل",
          imported_value_toman: 64_000,
          old_selling_price_toman: null,
          new_selling_price_toman: 80_000,
          rule_source: { scope: "category", target_id: "pcat_1", margin_basis_points: 1_500 },
        },
      ],
    })
    expect(JSON.stringify(preview)).not.toMatch(/irr|vprice_|source_?id/i)
  })
})
