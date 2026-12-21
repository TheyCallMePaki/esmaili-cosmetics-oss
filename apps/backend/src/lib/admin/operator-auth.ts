import type {
  AuthenticatedMedusaRequest,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

// Medusa's `requireMfa` only applies to identities that already enrolled a
// factor, and secret API keys skip it entirely. Operator routes must refuse
// both, so this runs after `authenticate` on every catalog operations matcher.
export const requireOperatorMfa = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) => {
  const auth = (req as AuthenticatedMedusaRequest).auth_context
  if (!auth?.actor_id) {
    res.status(401).json({
      code: "operator_user_required",
      message: "Operator routes require a signed-in admin user",
    })
    return
  }
  if (auth.actor_type !== "user") {
    res.status(403).json({
      code: "operator_user_required",
      message: "Operator routes require a signed-in admin user",
    })
    return
  }
  if (auth.mfa_enabled !== true) {
    res.status(403).json({
      code: "operator_mfa_not_enrolled",
      message: "Operator routes require two-factor authentication to be enabled",
    })
    return
  }
  if (!auth.mfa_challenge_completed_at) {
    res.status(401).json({
      code: "operator_mfa_required",
      message: "MFA verification is required to complete this request",
    })
    return
  }
  next()
}
