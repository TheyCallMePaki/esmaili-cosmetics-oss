import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

medusaIntegrationTestRunner({
  testSuite: ({ api }) => {
    describe("protected catalog import admin API", () => {
      it("rejects unauthenticated upload, confirmation, detail, and rejection report access", async () => {
        const requests = [
          api.post("/admin/hesabfa-imports", {}),
          api.get("/admin/hesabfa-imports/irun_missing"),
          api.post("/admin/hesabfa-imports/irun_missing/confirm", {
            digestSha256: "a".repeat(64),
            previewVersion: 1,
          }),
          api.get("/admin/hesabfa-imports/irun_missing/rejections"),
        ]

        const responses = await Promise.all(
          requests.map((request) => request.catch((error: any) => error.response)),
        )

        expect(responses.map((response) => response.status)).toEqual([
          401, 401, 401, 401,
        ])
      })
    })
  },
})

jest.setTimeout(300_000)
