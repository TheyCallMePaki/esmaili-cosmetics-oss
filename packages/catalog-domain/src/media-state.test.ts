import { describe, expect, it } from "vitest"
import { nextMediaState } from "./media-state"

describe("media review states", () => {
  it("allows the approved forward sequence", () => {
    expect(nextMediaState("missing", "source_recorded")).toBe("source_recorded")
    expect(nextMediaState("source_recorded", "editing")).toBe("editing")
    expect(nextMediaState("editing", "review")).toBe("review")
  })

  it("requires reviewer identity and timestamp for approval", () => {
    expect(() => nextMediaState("review", "approved")).toThrow(/reviewer/i)
    expect(() =>
      nextMediaState("review", "approved", {
        reviewerId: "user_01",
        approvedAt: "not-a-date",
      }),
    ).toThrow(/timestamp/i)
    expect(
      nextMediaState("review", "approved", {
        reviewerId: "user_01",
        approvedAt: "2026-09-10T08:00:00.000Z",
      }),
    ).toBe("approved")
  })

  it("requires a reason when review returns to editing", () => {
    expect(() => nextMediaState("review", "editing")).toThrow(/reason/i)
    expect(nextMediaState("review", "editing", { rejectionReason: "Shade mismatch" })).toBe("editing")
  })

  it("rejects skipped, repeated, and post-approval transitions", () => {
    expect(() => nextMediaState("missing", "review")).toThrow(/transition/i)
    expect(() => nextMediaState("editing", "editing")).toThrow(/transition/i)
    expect(() => nextMediaState("approved", "editing")).toThrow(/transition/i)
  })
})
