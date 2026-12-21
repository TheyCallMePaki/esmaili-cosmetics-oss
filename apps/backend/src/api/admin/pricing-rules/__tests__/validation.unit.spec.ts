import {
  parsePricingActivation,
  parsePricingDiscard,
  parsePricingDraft,
  parsePricingDraftEdit,
  parsePricingPreviewQuery,
  parsePricingRuleListQuery,
  requirePricingActor,
} from "../validation"

describe("pricing rule admin request validation", () => {
  it("accepts a draft with integer margins, a rounding rule and distinct overrides", () => {
    expect(
      parsePricingDraft({
        globalMarginBasisPoints: 2_500,
        roundingDirection: "nearest",
        roundingQuantumToman: 1_000,
        overrides: [
          { scope: "product", targetId: "prod_01ABC", marginBasisPoints: 1_000 },
          { scope: "category", targetId: "pcat_01DEF", marginBasisPoints: 0 },
        ],
      }),
    ).toEqual({
      global_margin_basis_points: 2_500,
      rounding_direction: "nearest",
      rounding_quantum_toman: 1_000,
      overrides: [
        { scope: "product", target_id: "prod_01ABC", margin_basis_points: 1_000 },
        { scope: "category", target_id: "pcat_01DEF", margin_basis_points: 0 },
      ],
    })
    expect(
      parsePricingDraft({
        globalMarginBasisPoints: 0,
        roundingDirection: "up",
        roundingQuantumToman: 1,
      }),
    ).toEqual({
      global_margin_basis_points: 0,
      rounding_direction: "up",
      rounding_quantum_toman: 1,
      overrides: [],
    })
  })

  it("refuses route-owned fields, fractions, negatives and ambiguous overrides", () => {
    const valid = {
      globalMarginBasisPoints: 2_500,
      roundingDirection: "nearest",
      roundingQuantumToman: 1_000,
    }
    for (const body of [
      null,
      [],
      { ...valid, createdBy: "forged" },
      { ...valid, status: "active" },
      { ...valid, version: 7 },
      { ...valid, globalMarginBasisPoints: -1 },
      { ...valid, globalMarginBasisPoints: 12.5 },
      { ...valid, globalMarginBasisPoints: "2500" },
      { ...valid, globalMarginBasisPoints: 100_001 },
      { ...valid, roundingDirection: "banker" },
      { ...valid, roundingQuantumToman: 0 },
      { ...valid, roundingQuantumToman: 1_000_001 },
      { ...valid, overrides: {} },
      { ...valid, overrides: [{ scope: "brand", targetId: "brand_1", marginBasisPoints: 1 }] },
      { ...valid, overrides: [{ scope: "product", targetId: "", marginBasisPoints: 1 }] },
      { ...valid, overrides: [{ scope: "product", targetId: "pcat_01ABC", marginBasisPoints: 1 }] },
      { ...valid, overrides: [{ scope: "category", targetId: "prod_01ABC", marginBasisPoints: 1 }] },
      { ...valid, overrides: [{ scope: "product", targetId: "prod_01ABC", marginBasisPoints: -5 }] },
      {
        ...valid,
        overrides: [
          { scope: "product", targetId: "prod_01ABC", marginBasisPoints: 1 },
          { scope: "product", targetId: "prod_01ABC", marginBasisPoints: 2 },
        ],
      },
      {
        ...valid,
        overrides: [
          { scope: "product", targetId: "prod_01ABC", marginBasisPoints: 1, extra: true },
        ],
      },
      {
        ...valid,
        overrides: Array.from({ length: 501 }, (_, index) => ({
          scope: "product",
          targetId: `prod_${index}`,
          marginBasisPoints: 1,
        })),
      },
    ]) {
      expect(() => parsePricingDraft(body)).toThrow(/pricing/i)
    }
  })

  it("binds preview and activation to a positive revision and nothing else", () => {
    expect(parsePricingPreviewQuery({ expectedRevision: "3" })).toEqual({
      expected_revision: 3,
    })
    expect(parsePricingActivation({ expectedRevision: 3 })).toEqual({
      expected_revision: 3,
    })
    for (const query of [{}, { expectedRevision: "0" }, { expectedRevision: "1.5" }, { expectedRevision: ["1", "2"] }, { expectedRevision: "1", actorId: "x" }]) {
      expect(() => parsePricingPreviewQuery(query)).toThrow(/pricing/i)
    }
    for (const body of [{}, { expectedRevision: 0 }, { expectedRevision: "1" }, { expectedRevision: 1, actorId: "forged" }]) {
      expect(() => parsePricingActivation(body)).toThrow(/pricing/i)
    }
    expect(() => requirePricingActor(undefined)).toThrow(/authenticated actor/i)
    expect(requirePricingActor("user_1")).toBe("user_1")
  })

  it("edits a draft only against the revision the operator saw", () => {
    expect(
      parsePricingDraftEdit({
        expectedRevision: 2,
        globalMarginBasisPoints: 3_000,
        roundingDirection: "up",
        roundingQuantumToman: 500,
        overrides: [
          { scope: "category", targetId: "pcat_01DEF", marginBasisPoints: 1_250 },
        ],
      }),
    ).toEqual({
      expected_revision: 2,
      global_margin_basis_points: 3_000,
      rounding_direction: "up",
      rounding_quantum_toman: 500,
      overrides: [
        { scope: "category", target_id: "pcat_01DEF", margin_basis_points: 1_250 },
      ],
    })
    const valid = {
      expectedRevision: 2,
      globalMarginBasisPoints: 3_000,
      roundingDirection: "up",
      roundingQuantumToman: 500,
    }
    for (const body of [
      null,
      { ...valid, expectedRevision: undefined },
      { ...valid, expectedRevision: 0 },
      { ...valid, expectedRevision: "2" },
      { ...valid, createdBy: "forged" },
      { ...valid, status: "discarded" },
      { ...valid, globalMarginBasisPoints: -1 },
    ]) {
      expect(() => parsePricingDraftEdit(body)).toThrow(/pricing/i)
    }

    expect(parsePricingDiscard({ expectedRevision: 4 })).toEqual({
      expected_revision: 4,
    })
    for (const body of [{}, { expectedRevision: 0 }, { expectedRevision: "4" }, { expectedRevision: 4, actorId: "forged" }]) {
      expect(() => parsePricingDiscard(body)).toThrow(/pricing/i)
    }
  })

  it("bounds the version history query", () => {
    expect(parsePricingRuleListQuery({})).toEqual({ limit: 20, offset: 0 })
    expect(parsePricingRuleListQuery({ limit: "50", offset: "40" })).toEqual({
      limit: 50,
      offset: 40,
    })
    for (const query of [{ limit: "0" }, { limit: "51" }, { offset: "-1" }, { offset: "10001" }, { status: "active" }]) {
      expect(() => parsePricingRuleListQuery(query)).toThrow(/pricing rule list/i)
    }
  })
})
