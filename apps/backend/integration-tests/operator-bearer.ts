import { generateJwtToken } from "@medusajs/framework/utils"

// A signed admin-user bearer for HTTP specs. Claims default to an operator
// who enrolled MFA and completed the challenge; specs override them to test
// refusals.
export const operatorBearer = (claims: Record<string, unknown> = {}) => ({
  headers: {
    authorization: `Bearer ${generateJwtToken(
      {
        actor_id: "user_operator",
        actor_type: "user",
        auth_identity_id: "authid_operator",
        app_metadata: { user_id: "user_operator" },
        user_metadata: {},
        mfa_enabled: true,
        mfa_challenge_completed_at: new Date().toISOString(),
        ...claims,
      },
      { secret: process.env.JWT_SECRET!, expiresIn: "1h" },
    )}`,
  },
})
