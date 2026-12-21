import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

medusaIntegrationTestRunner({
  testSuite: ({ api }) => {
    describe("GET /health", () => {
      it("reports a healthy application", async () => {
        const response = await api.get("/health")

        expect(response.status).toBe(200)
        expect(response.data).toBe("OK")
      })
    })
  },
})

jest.setTimeout(300_000)
