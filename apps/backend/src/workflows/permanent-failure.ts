import { PermanentStepFailureError } from "@medusajs/framework/orchestration"
import type { MedusaError } from "@medusajs/framework/utils"

// `StepResponse.permanentFailure` keeps only the message, so Medusa's HTTP
// error handler answered every refusal with 500. Keeping the MedusaError type
// on the same failure lets a stale revision stay 409, bad input 400 and a
// missing record 404, which the operator screens rely on.
export const permanentFailureKeepingType = (error: MedusaError): never => {
  throw Object.assign(new PermanentStepFailureError(error.message), {
    type: error.type,
  })
}
