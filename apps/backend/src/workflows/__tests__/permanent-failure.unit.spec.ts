import { PermanentStepFailureError } from "@medusajs/framework/orchestration"
import { MedusaError, serializeError } from "@medusajs/framework/utils"
import { getHttpResponseFromError } from "@medusajs/framework/http"
import { rethrowCatalogMediaWorkflowError } from "../catalog-media/errors"
import { rethrowProductReviewWorkflowError } from "../product-review/errors"

const failureFrom = (rethrow: (error: unknown) => never, error: unknown) => {
  try {
    rethrow(error)
  } catch (failure) {
    return failure
  }
  throw new Error("expected the helper to throw")
}

describe.each([
  ["catalog media", rethrowCatalogMediaWorkflowError],
  ["product review", rethrowProductReviewWorkflowError],
])("%s workflow refusals", (_name, rethrow) => {
  it.each([
    [MedusaError.Types.CONFLICT, 409],
    [MedusaError.Types.INVALID_DATA, 400],
    [MedusaError.Types.NOT_ALLOWED, 400],
    [MedusaError.Types.NOT_FOUND, 404],
  ])("stays a permanent failure and keeps %s as HTTP %i", (type, status) => {
    const failure = failureFrom(rethrow, new MedusaError(type, "refused"))

    expect(PermanentStepFailureError.isPermanentStepFailureError(failure)).toBe(true)
    // The orchestrator stores the serialized error and rethrows that copy.
    expect(getHttpResponseFromError(serializeError(failure)).statusCode).toBe(status)
  })

  it("rethrows unexpected errors unchanged", () => {
    const unexpected = new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "broken")

    expect(failureFrom(rethrow, unexpected)).toBe(unexpected)
  })
})
