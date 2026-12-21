import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { PRODUCT_REVIEW_MODULE } from ".."
import { ProductReview } from "../models/product-review"
import { ReviewReply } from "../models/review-reply"
import ProductReviewModuleService from "../service"

const moduleModels = [ProductReview, ReviewReply]

const pendingReview = (suffix: string) => ({
  display_name: `Shopper ${suffix}`,
  text: `Useful review ${suffix}`,
  verification: "unverified" as const,
  submitted_at: new Date(`2026-09-14T08:0${suffix}:00.000Z`),
})

moduleIntegrationTestRunner<ProductReviewModuleService>({
  moduleName: PRODUCT_REVIEW_MODULE,
  moduleModels,
  resolve: "./src/modules/product-review",
  testSuite: ({ service }) => {
    describe("ProductReviewModuleService", () => {
      it("allows one pending moderation decision and rejects stale or terminal transitions", async () => {
        const review = await service.createPendingReview(pendingReview("1"))

        const approved = await service.moderateReview({
          id: review.id,
          decision: "approved",
          expected_revision: 0,
          rejection_reason: null,
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:00:00.000Z"),
        })

        expect(approved).toMatchObject({
          state: "approved",
          revision: 1,
          moderated_by: "user_moderator",
          rejection_reason: null,
        })
        await expect(
          service.moderateReview({
            id: review.id,
            decision: "rejected",
            expected_revision: 0,
            rejection_reason: "Too late",
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T09:01:00.000Z"),
          }),
        ).rejects.toThrow(/pending|revision/i)
      })

      it("requires a rejection reason", async () => {
        const review = await service.createPendingReview(pendingReview("2"))

        await expect(
          service.moderateReview({
            id: review.id,
            decision: "rejected",
            expected_revision: 0,
            rejection_reason: "  ",
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T09:00:00.000Z"),
          }),
        ).rejects.toThrow(/reason/i)
      })

      it("allows at most one official reply on an approved review", async () => {
        const review = await service.createPendingReview(pendingReview("3"))
        await expect(
          service.addOfficialReply({
            review_id: review.id,
            expected_revision: 0,
            text: "Thank you",
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T09:00:00.000Z"),
          }),
        ).rejects.toThrow(/approved/i)

        await service.moderateReview({
          id: review.id,
          decision: "approved",
          expected_revision: 0,
          rejection_reason: null,
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:00:00.000Z"),
        })
        const result = await service.addOfficialReply({
          review_id: review.id,
          expected_revision: 1,
          text: "  Thank you for the review.  ",
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:01:00.000Z"),
        })

        expect(result.review.revision).toBe(2)
        expect(result.reply).toMatchObject({
          text: "Thank you for the review.",
          replied_by: "user_moderator",
        })
        await expect(
          service.addOfficialReply({
            review_id: review.id,
            expected_revision: 2,
            text: "Second reply",
            actor_id: "user_moderator",
            occurred_at: new Date("2026-09-14T09:02:00.000Z"),
          }),
        ).rejects.toThrow(/one official reply/i)
      })

      it("soft-deletes a review and its official reply", async () => {
        const review = await service.createPendingReview(pendingReview("4"))
        await service.moderateReview({
          id: review.id,
          decision: "approved",
          expected_revision: 0,
          rejection_reason: null,
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:00:00.000Z"),
        })
        const { reply } = await service.addOfficialReply({
          review_id: review.id,
          expected_revision: 1,
          text: "Official answer",
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:01:00.000Z"),
        })

        await service.softDeleteReview(review.id)

        expect(await service.listProductReviews({ id: review.id })).toEqual([])
        expect(await service.listReviewReplies({ id: reply.id })).toEqual([])
      })

      it("projects only approved reviews and hides moderation fields", async () => {
        const pending = await service.createPendingReview(pendingReview("5"))
        const rejected = await service.createPendingReview(pendingReview("6"))
        const approved = await service.createPendingReview({
          ...pendingReview("7"),
          verification: "verified_purchase",
        })
        await service.moderateReview({
          id: rejected.id,
          decision: "rejected",
          expected_revision: 0,
          rejection_reason: "Unsupported claim",
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:00:00.000Z"),
        })
        await service.moderateReview({
          id: approved.id,
          decision: "approved",
          expected_revision: 0,
          rejection_reason: null,
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:01:00.000Z"),
        })
        await service.addOfficialReply({
          review_id: approved.id,
          expected_revision: 1,
          text: "Official answer",
          actor_id: "user_moderator",
          occurred_at: new Date("2026-09-14T09:02:00.000Z"),
        })

        const projected = await service.listApprovedPublicReviews([
          pending.id,
          rejected.id,
          approved.id,
        ])

        expect(projected).toEqual([
          {
            id: approved.id,
            displayName: "Shopper 7",
            text: "Useful review 7",
            createdAt: "2026-09-14T08:07:00.000Z",
            verification: "verified_purchase",
            officialReply: {
              text: "Official answer",
              createdAt: "2026-09-14T09:02:00.000Z",
            },
          },
        ])
        expect(JSON.stringify(projected)).not.toMatch(/moderated|rejection|replied_by/u)
      })

      it("blocks direct generated mutations", async () => {
        await expect(
          service.createProductReviews({
            ...pendingReview("8"),
            state: "approved",
            revision: 0,
          }),
        ).rejects.toThrow(/review workflow methods/i)
      })
    })
  },
})

jest.setTimeout(300_000)
