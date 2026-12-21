import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { createApiKeysWorkflow } from "@medusajs/medusa/core-flows"
import { operatorBearer as bearer } from "../operator-bearer"

const operatorPaths = [
  "/admin/catalog-media",
  "/admin/product-reviews/review_missing",
  "/admin/hesabfa-imports/import_missing",
  "/admin/pricing-rules",
]

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    const statuses = async (config: Record<string, unknown>) => {
      const responses = await Promise.all(
        operatorPaths.map((path) =>
          api.get(path, config).catch((error: any) => error.response),
        ),
      )
      return responses.map((response) => ({
        status: response.status,
        code: response.data?.code,
      }))
    }

    describe("operator routes require an enrolled, completed MFA challenge", () => {
      it("refuses a signed-in admin user who never enrolled MFA", async () => {
        expect(
          await statuses(
            bearer({ mfa_enabled: false, mfa_challenge_completed_at: null }),
          ),
        ).toEqual(
          operatorPaths.map(() => ({
            status: 403,
            code: "operator_mfa_not_enrolled",
          })),
        )
      })

      it("refuses an enrolled user whose session skipped the challenge", async () => {
        const result = await statuses(
          bearer({ mfa_enabled: true, mfa_challenge_completed_at: null }),
        )
        expect(result.map(({ status }) => status)).toEqual(
          operatorPaths.map(() => 401),
        )
      })

      it("refuses a secret API key", async () => {
        const {
          result: [apiKey],
        } = await createApiKeysWorkflow(getContainer()).run({
          input: {
            api_keys: [
              { title: "Operator auth secret", type: "secret", created_by: "" },
            ],
          },
        })
        const basic = Buffer.from(`${apiKey.token}:`).toString("base64")

        expect(
          await statuses({ headers: { authorization: `Basic ${basic}` } }),
        ).toEqual(
          operatorPaths.map(() => ({
            status: 403,
            code: "operator_user_required",
          })),
        )
      })

      it("admits an enrolled user who completed the challenge", async () => {
        const response = await api.get("/admin/catalog-media", bearer())
        expect(response.status).toBe(200)
        expect(response.data).toEqual({ media: [], count: 0 })
      })
    })
  },
})

jest.setTimeout(300_000)
