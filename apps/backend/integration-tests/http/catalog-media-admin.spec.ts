import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

medusaIntegrationTestRunner({
  testSuite: ({ api }) => {
    describe("protected catalog media admin API", () => {
      it("rejects unauthenticated process, review, approval, rejection, and detail access", async () => {
        const requests = [
          api.post("/admin/catalog-media", {}),
          api.get("/admin/catalog-media/media_missing"),
          api.post("/admin/catalog-media/media_missing/submit-review", {
            expectedRevision: 1,
            expectedMasterDigestSha256: "a".repeat(64),
          }),
          api.post("/admin/catalog-media/media_missing/approve", {
            expectedRevision: 1,
            expectedMasterDigestSha256: "a".repeat(64),
          }),
          api.post("/admin/catalog-media/media_missing/reject", {
            expectedRevision: 1,
            expectedMasterDigestSha256: "a".repeat(64),
            rejectionReason: "Mismatch",
          }),
        ]

        const responses = await Promise.all(
          requests.map((request) => request.catch((error: any) => error.response)),
        )

        expect(responses.map((response) => response.status)).toEqual([
          401, 401, 401, 401, 401,
        ])
      })
    })
  },
})

jest.setTimeout(300_000)
