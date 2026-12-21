import { MedusaError } from "@medusajs/framework/utils"
import { permanentFailureKeepingType } from "../permanent-failure"

const PERMANENT_REVIEW_ERROR_TYPES = new Set([
  MedusaError.Types.CONFLICT,
  MedusaError.Types.INVALID_DATA,
  MedusaError.Types.NOT_ALLOWED,
  MedusaError.Types.NOT_FOUND,
])

export const rethrowProductReviewWorkflowError = (error: unknown): never => {
  if (
    MedusaError.isMedusaError(error) &&
    PERMANENT_REVIEW_ERROR_TYPES.has(error.type)
  ) {
    return permanentFailureKeepingType(error)
  }
  throw error
}
