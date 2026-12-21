import { requireOperatorMfa } from "../operator-auth"

const response = () => {
  const result = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(body: unknown) {
      this.body = body
      return this
    },
  }
  return result
}

const userContext = (overrides: Record<string, unknown> = {}) => ({
  actor_id: "user_1",
  actor_type: "user",
  auth_identity_id: "authid_1",
  app_metadata: {},
  user_metadata: {},
  mfa_enabled: true,
  mfa_challenge_completed_at: "2026-09-30T10:00:00.000Z",
  ...overrides,
})

const run = (auth_context: unknown) => {
  const res = response()
  const next = jest.fn()
  requireOperatorMfa({ auth_context } as any, res as any, next)
  return { res, next }
}

describe("operator MFA requirement", () => {
  it("lets through a signed-in admin user who completed an MFA challenge", () => {
    const { res, next } = run(userContext())

    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith()
    expect(res.statusCode).toBe(200)
  })

  it("refuses an admin user who never enrolled an MFA factor", () => {
    const { res, next } = run(
      userContext({ mfa_enabled: false, mfa_challenge_completed_at: null }),
    )

    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(403)
    expect(res.body).toEqual({
      code: "operator_mfa_not_enrolled",
      message: "Operator routes require two-factor authentication to be enabled",
    })
  })

  it("treats a missing MFA flag as not enrolled", () => {
    const { res, next } = run(
      userContext({ mfa_enabled: undefined, mfa_challenge_completed_at: undefined }),
    )

    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(403)
    expect((res.body as { code: string }).code).toBe("operator_mfa_not_enrolled")
  })

  it("refuses an enrolled user whose session has not completed the challenge", () => {
    const { res, next } = run(userContext({ mfa_challenge_completed_at: null }))

    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(401)
    expect(res.body).toEqual({
      code: "operator_mfa_required",
      message: "MFA verification is required to complete this request",
    })
  })

  it("refuses secret API keys, which cannot complete an MFA challenge", () => {
    const { res, next } = run({
      actor_id: "apk_1",
      actor_type: "api-key",
      auth_identity_id: "",
      app_metadata: {},
      user_metadata: {},
    })

    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(403)
    expect(res.body).toEqual({
      code: "operator_user_required",
      message: "Operator routes require a signed-in admin user",
    })
  })

  it("refuses a request without an authenticated actor", () => {
    const { res, next } = run(undefined)

    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(401)
    expect((res.body as { code: string }).code).toBe("operator_user_required")
  })
})
