import {
  parseOfficialReply,
  parseReviewApproval,
  parseReviewListQuery,
  parseReviewRejection,
  requireProductReviewActor,
} from "../validation"

describe("product review admin request validation", () => {
  it("accepts only route-owned moderation inputs", () => {
    expect(parseReviewApproval({ expectedRevision: 0 })).toEqual({
      expected_revision: 0,
    })
    expect(
      parseReviewRejection({
        expectedRevision: 1,
        rejectionReason: "Unsupported claim",
      }),
    ).toEqual({
      expected_revision: 1,
      rejection_reason: "Unsupported claim",
    })
    expect(() =>
      parseReviewApproval({ expectedRevision: 0, actorId: "forged" }),
    ).toThrow(/unsupported field/i)
    expect(() =>
      parseReviewRejection({
        expectedRevision: 0,
        rejectionReason: "No",
        action: "catalog.review.approve",
      }),
    ).toThrow(/unsupported field/i)
  })

  it("validates reply input and requires a trusted actor", () => {
    expect(parseOfficialReply({ expectedRevision: 1, text: "Thank you" })).toEqual({
      expected_revision: 1,
      text: "Thank you",
    })
    expect(() => parseOfficialReply({ expectedRevision: -1, text: "No" })).toThrow(
      /expected revision/i,
    )
    expect(() => requireProductReviewActor(undefined)).toThrow(/authenticated actor/i)
  })

  it("bounds the moderation queue query and defaults to pending", () => {
    expect(parseReviewListQuery({})).toEqual({
      state: "pending",
      limit: 20,
      offset: 0,
    })
    expect(
      parseReviewListQuery({ state: "approved", limit: "10", offset: "20" }),
    ).toEqual({ state: "approved", limit: 10, offset: 20 })
    expect(parseReviewListQuery({ state: "rejected", limit: "50" })).toEqual({
      state: "rejected",
      limit: 50,
      offset: 0,
    })

    for (const query of [
      { state: "deleted" },
      { state: ["pending", "approved"] },
      { limit: "0" },
      { limit: "51" },
      { limit: "1.5" },
      { limit: "abc" },
      { offset: "-1" },
      { offset: "10001" },
      { q: "search" },
    ]) {
      expect(() => parseReviewListQuery(query)).toThrow(/review list/i)
    }
  })
})
