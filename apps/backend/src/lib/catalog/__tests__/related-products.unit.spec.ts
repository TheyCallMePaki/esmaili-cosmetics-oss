import {
  selectRelatedProducts,
  type RelatedProductCandidate,
} from "../related-products"

const candidate = (
  id: string,
  overrides: Partial<RelatedProductCandidate> = {},
): RelatedProductCandidate => ({
  id,
  brandId: "brand_other",
  purposeIds: [],
  isPublished: true,
  isAvailable: true,
  rank: 0,
  ...overrides,
})

describe("selectRelatedProducts", () => {
  it.each([
    {
      name: "fills two purpose slots and one distinct brand slot",
      candidates: [
        candidate("purpose-b", { purposeIds: ["dry"], rank: 2 }),
        candidate("purpose-a", { purposeIds: ["dry"], rank: 1 }),
        candidate("brand-a", { brandId: "brand_current", rank: 3 }),
      ],
      expected: { samePurpose: ["purpose-a", "purpose-b"], sameBrand: "brand-a" },
    },
    {
      name: "returns partial slots when inventory cannot fill all three",
      candidates: [candidate("purpose-a", { purposeIds: ["dry"] })],
      expected: { samePurpose: ["purpose-a"], sameBrand: null },
    },
    {
      name: "never duplicates the current product or a candidate across slots",
      candidates: [
        candidate("prod_current", {
          brandId: "brand_current",
          purposeIds: ["dry"],
        }),
        candidate("both", {
          brandId: "brand_current",
          purposeIds: ["dry"],
        }),
        candidate("both", {
          brandId: "brand_current",
          purposeIds: ["dry"],
          rank: 1,
        }),
        candidate("brand-only", { brandId: "brand_current" }),
      ],
      expected: { samePurpose: ["both"], sameBrand: "brand-only" },
    },
    {
      name: "filters out-of-stock candidates",
      candidates: [
        candidate("out", { purposeIds: ["dry"], isAvailable: false }),
        candidate("in", { purposeIds: ["dry"] }),
      ],
      expected: { samePurpose: ["in"], sameBrand: null },
    },
    {
      name: "filters unpublished candidates",
      candidates: [
        candidate("draft", { brandId: "brand_current", isPublished: false }),
        candidate("published", { brandId: "brand_current" }),
      ],
      expected: { samePurpose: [], sameBrand: "published" },
    },
    {
      name: "breaks equal-rank ties by stable ID order",
      candidates: [
        candidate("purpose-z", { purposeIds: ["dry"], rank: 1 }),
        candidate("purpose-a", { purposeIds: ["dry"], rank: 1 }),
        candidate("purpose-m", { purposeIds: ["dry"], rank: 1 }),
      ],
      expected: { samePurpose: ["purpose-a", "purpose-m"], sameBrand: null },
    },
  ])("$name", ({ candidates, expected }) => {
    const result = selectRelatedProducts({
      currentProductId: "prod_current",
      currentBrandId: "brand_current",
      currentPurposeIds: ["dry"],
      candidates,
    })

    expect({
      samePurpose: result.samePurpose.map((item) => item.id),
      sameBrand: result.sameBrand?.id ?? null,
    }).toEqual(expected)
  })
})
