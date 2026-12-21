import {
  parseMediaListQuery,
  parseProcessMediaMetadata,
  parseRejection,
  parseReviewExpectation,
} from "../validation"

const validMetadata = {
  productId: "prod_media",
  productVariantId: null,
  purpose: "primary",
  altText: "تصویر اصلی محصول",
  sortOrder: 0,
  sourceType: "manufacturer",
  sourceUrl: "https://manufacturer.example/product.webp",
  storeOwnedReference: null,
  permissionBasis: "Manufacturer permits retailer catalog use",
  packagingMatchChecklist: {
    brand: true,
    productName: true,
    variantOrSize: true,
    packagingVersion: true,
  },
}

describe("catalog media admin request validation", () => {
  it("maps the bounded multipart metadata envelope to workflow fields", () => {
    expect(parseProcessMediaMetadata(JSON.stringify(validMetadata))).toEqual({
      product_id: "prod_media",
      product_variant_id: null,
      purpose: "primary",
      alt_text: "تصویر اصلی محصول",
      sort_order: 0,
      source_type: "manufacturer",
      source_url: "https://manufacturer.example/product.webp",
      store_owned_reference: null,
      permission_basis: "Manufacturer permits retailer catalog use",
      packaging_match_checklist: {
        brand: true,
        product_name: true,
        variant_or_size: true,
        packaging_version: true,
        notes: undefined,
      },
    })
  })

  it("rejects client-supplied actor or audit fields", () => {
    expect(() =>
      parseProcessMediaMetadata(
        JSON.stringify({
          ...validMetadata,
          actorId: "forged_actor",
          auditEvent: { action: "catalog.media.approve" },
        }),
      ),
    ).toThrow(/unsupported field/i)
  })

  it("requires exact optimistic-concurrency review values", () => {
    expect(
      parseReviewExpectation({
        expectedRevision: 3,
        expectedMasterDigestSha256: "a".repeat(64),
      }),
    ).toEqual({
      expected_revision: 3,
      expected_master_digest_sha256: "a".repeat(64),
    })
    expect(() =>
      parseReviewExpectation({
        expectedRevision: 0,
        expectedMasterDigestSha256: "A".repeat(64),
      }),
    ).toThrow(/positive expected revision/i)
  })

  it("requires a rejection reason without accepting extra state fields", () => {
    expect(
      parseRejection({
        expectedRevision: 4,
        expectedMasterDigestSha256: "b".repeat(64),
        rejectionReason: "Packaging no longer matches",
      }),
    ).toMatchObject({
      expected_revision: 4,
      rejection_reason: "Packaging no longer matches",
    })
    expect(() =>
      parseRejection({
        expectedRevision: 4,
        expectedMasterDigestSha256: "b".repeat(64),
        rejectionReason: "Mismatch",
        state: "approved",
      }),
    ).toThrow(/unsupported field/i)
  })
})

describe("catalog media list query", () => {
  it("defaults to the review queue and bounds paging", () => {
    expect(parseMediaListQuery({})).toEqual({ state: "review", limit: 20, offset: 0 })
    expect(parseMediaListQuery({ state: "editing", limit: "50", offset: "40" })).toEqual({
      state: "editing",
      limit: 50,
      offset: 40,
    })
    expect(parseMediaListQuery({ state: "approved" })).toMatchObject({ state: "approved" })
  })

  it.each([
    [{ state: "missing" }],
    [{ state: ["review", "approved"] }],
    [{ limit: "0" }],
    [{ limit: "51" }],
    [{ offset: "10001" }],
    [{ offset: "-1" }],
    [{ limit: "2.5" }],
    [{ product_id: "prod_1" }],
  ])("rejects %j", (query) => {
    expect(() => parseMediaListQuery(query)).toThrow()
  })
})
