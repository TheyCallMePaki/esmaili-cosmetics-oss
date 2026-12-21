import { asToman, irrToToman } from "@esmaili/catalog-domain"
import { calculateCatalogPrice } from "../engine"

const baseRule = {
  globalMarginBasisPoints: 0,
  roundingDirection: "nearest" as const,
  roundingQuantumToman: 1,
  overrides: [],
}

describe("calculateCatalogPrice", () => {
  it.each([
    {
      label: "zero margin",
      importedValueToman: 125_000,
      marginBasisPoints: 0,
      expectedToman: 125_000,
    },
    {
      label: "integer basis points",
      importedValueToman: 125_000,
      marginBasisPoints: 2_500,
      expectedToman: 156_250,
    },
    {
      label: "large safe values",
      importedValueToman: 800_000_000_000_000,
      marginBasisPoints: 100,
      expectedToman: 808_000_000_000_000,
    },
  ])("computes $label without floating-point arithmetic", ({
    importedValueToman,
    marginBasisPoints,
    expectedToman,
  }) => {
    const result = calculateCatalogPrice(asToman(importedValueToman), {
      ...baseRule,
      globalMarginBasisPoints: marginBasisPoints,
    }, {
      productId: "prod_1",
      categoryIds: [],
    })

    expect(result).toEqual({
      sellingPriceToman: expectedToman,
      projectionIrr: expectedToman * 10,
      resolvedRuleSource: {
        scope: "global",
        marginBasisPoints,
      },
    })
    expect(irrToToman(result.projectionIrr)).toBe(expectedToman)
  })

  it("uses product overrides before category overrides before the global rule", () => {
    const rule = {
      ...baseRule,
      globalMarginBasisPoints: 1_000,
      overrides: [
        {
          scope: "category" as const,
          targetId: "pcat_skin",
          marginBasisPoints: 2_000,
        },
        {
          scope: "product" as const,
          targetId: "prod_1",
          marginBasisPoints: 3_000,
        },
      ],
    }

    expect(calculateCatalogPrice(asToman(100), rule, {
      productId: "prod_1",
      categoryIds: ["pcat_skin"],
    })).toMatchObject({
      sellingPriceToman: 130,
      resolvedRuleSource: {
        scope: "product",
        targetId: "prod_1",
        marginBasisPoints: 3_000,
      },
    })

    expect(calculateCatalogPrice(asToman(100), rule, {
      productId: "prod_2",
      categoryIds: ["pcat_skin"],
    })).toMatchObject({
      sellingPriceToman: 120,
      resolvedRuleSource: {
        scope: "category",
        targetId: "pcat_skin",
        marginBasisPoints: 2_000,
      },
    })

    expect(calculateCatalogPrice(asToman(100), rule, {
      productId: "prod_2",
      categoryIds: [],
    })).toMatchObject({
      sellingPriceToman: 110,
      resolvedRuleSource: {
        scope: "global",
        marginBasisPoints: 1_000,
      },
    })
  })

  it.each([
    ["down", 150],
    ["nearest", 150],
    ["up", 200],
  ] as const)("rounds %s to the configured Toman quantum", (
    roundingDirection,
    expectedToman,
  ) => {
    const result = calculateCatalogPrice(asToman(151), {
      ...baseRule,
      globalMarginBasisPoints: 1,
      roundingDirection,
      roundingQuantumToman: 50,
    }, {
      productId: "prod_1",
      categoryIds: [],
    })

    expect(result.sellingPriceToman).toBe(expectedToman)
  })

  it("rounds exact half quanta upward in nearest mode", () => {
    const result = calculateCatalogPrice(asToman(125), {
      ...baseRule,
      roundingQuantumToman: 50,
    }, {
      productId: "prod_1",
      categoryIds: [],
    })

    expect(result.sellingPriceToman).toBe(150)
  })

  it("rejects ambiguous matching overrides at the same scope", () => {
    expect(() => calculateCatalogPrice(asToman(100), {
      ...baseRule,
      overrides: [
        { scope: "product", targetId: "prod_1", marginBasisPoints: 1_000 },
        { scope: "product", targetId: "prod_1", marginBasisPoints: 2_000 },
      ],
    }, {
      productId: "prod_1",
      categoryIds: [],
    })).toThrow(/ambiguous product/i)

    expect(() => calculateCatalogPrice(asToman(100), {
      ...baseRule,
      overrides: [
        { scope: "category", targetId: "pcat_a", marginBasisPoints: 1_000 },
        { scope: "category", targetId: "pcat_b", marginBasisPoints: 2_000 },
      ],
    }, {
      productId: "prod_1",
      categoryIds: ["pcat_a", "pcat_b"],
    })).toThrow(/ambiguous category/i)
  })

  it.each([
    { globalMarginBasisPoints: -1 },
    { globalMarginBasisPoints: 1.5 },
    { roundingQuantumToman: 0 },
    { roundingQuantumToman: 1.5 },
  ])("rejects invalid integer rule input %#", (invalid) => {
    expect(() => calculateCatalogPrice(asToman(100), {
      ...baseRule,
      ...invalid,
    }, {
      productId: "prod_1",
      categoryIds: [],
    })).toThrow()
  })

  it("rejects a result whose exact IRR projection would overflow", () => {
    const largestProjectableToman = Math.floor(Number.MAX_SAFE_INTEGER / 10)

    expect(() => calculateCatalogPrice(asToman(largestProjectableToman + 1), {
      ...baseRule,
    }, {
      productId: "prod_1",
      categoryIds: [],
    })).toThrow(/IRR projection.*safe integer/i)
  })
})
