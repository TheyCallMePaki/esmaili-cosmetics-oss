import { MedusaError } from "@medusajs/framework/utils"
import { permanentFailureKeepingType } from "../permanent-failure"

const PERMANENT_PRICING_ERROR_TYPES = new Set([
  MedusaError.Types.CONFLICT,
  MedusaError.Types.INVALID_DATA,
  MedusaError.Types.NOT_ALLOWED,
  MedusaError.Types.NOT_FOUND,
])

// A stale revision or a rule that is no longer a draft is a conflict (409),
// so the operator screen stops instead of resubmitting.
export const refusePricing = (
  type: (typeof MedusaError.Types)[keyof typeof MedusaError.Types],
  message: string,
): never => permanentFailureKeepingType(new MedusaError(type, message))

export const rethrowCatalogPricingWorkflowError = (error: unknown): never => {
  if (
    MedusaError.isMedusaError(error) &&
    PERMANENT_PRICING_ERROR_TYPES.has(error.type)
  ) {
    return permanentFailureKeepingType(error)
  }
  throw error
}
