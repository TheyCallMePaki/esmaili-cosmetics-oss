import { describe, expect, it } from "vitest"
import {
  AVAILABILITY_STATES,
  IMPORT_PREVIEW_STATES,
  MEDIA_STATES,
  REVIEW_STATES,
  REVIEW_VERIFICATION_STATES,
} from "./contracts"

describe("catalog contract discriminants", () => {
  it("keeps import and media workflow states explicit", () => {
    expect(IMPORT_PREVIEW_STATES).toEqual(["new", "changed", "unchanged", "warning", "rejected"])
    expect(MEDIA_STATES).toEqual(["missing", "source_recorded", "editing", "review", "approved"])
  })

  it("keeps public stock and review states bounded", () => {
    expect(AVAILABILITY_STATES).toEqual(["in_stock", "low_stock", "out_of_stock"])
    expect(REVIEW_STATES).toEqual(["pending", "approved", "rejected"])
    expect(REVIEW_VERIFICATION_STATES).toEqual(["unverified", "verified_purchase"])
  })
})
