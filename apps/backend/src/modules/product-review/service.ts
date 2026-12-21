import type {
  CatalogReviewDto,
  ReviewState,
  ReviewVerificationState,
} from "@esmaili/catalog-domain"
import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import { ProductReview } from "./models/product-review"
import { ReviewReply } from "./models/review-reply"

const ProductReviewServiceBase = MedusaService({ ProductReview, ReviewReply })
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u

type CreatePendingReviewInput = {
  display_name: string
  text: string
  verification: ReviewVerificationState
  submitted_at: Date | string
}

type ModerateReviewInput = {
  id: string
  decision: Extract<ReviewState, "approved" | "rejected">
  expected_revision: number
  rejection_reason: string | null
  actor_id: string
  occurred_at: Date | string
}

type AddOfficialReplyInput = {
  review_id: string
  expected_revision: number
  text: string
  actor_id: string
  occurred_at: Date | string
}

export type ProductReviewSnapshot = {
  id: string
  state: ReviewState
  revision: number
  moderated_by: string | null
  moderated_at: Date | string | null
  rejection_reason: string | null
}

const fail = (
  message: string,
  type = MedusaError.Types.INVALID_DATA,
): never => {
  throw new MedusaError(type, message)
}

const requiredText = (name: string, value: string, maximumLength: number) => {
  const normalized = value?.normalize("NFKC").trim()
  if (
    !normalized ||
    normalized.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(normalized)
  ) {
    fail(`${name} is missing, too long, or contains control characters`)
  }
  return normalized
}

const validDate = (name: string, value: Date | string) => {
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) fail(`${name} requires a valid timestamp`)
  return date
}

const toIsoString = (value: Date | string) => new Date(value).toISOString()

const assertExpectedRevision = (review: any, expectedRevision: number) => {
  if (
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0 ||
    review.revision !== expectedRevision
  ) {
    fail(
      "Product review revision no longer matches the moderated state",
      MedusaError.Types.CONFLICT,
    )
  }
}

class ProductReviewModuleService extends ProductReviewServiceBase {
  private readonly unsafeCreateProductReviews: (data: any) => Promise<any>
  private readonly unsafeUpdateProductReviews: (data: any) => Promise<any>
  private readonly unsafeSoftDeleteProductReviews: (ids: string[]) => Promise<any>
  private readonly unsafeCreateReviewReplies: (data: any) => Promise<any>
  private readonly unsafeDeleteReviewReplies: (ids: string[]) => Promise<any>

  constructor(...args: any[]) {
    super(...args)
    this.unsafeCreateProductReviews = this.createProductReviews.bind(this) as any
    this.unsafeUpdateProductReviews = this.updateProductReviews.bind(this) as any
    this.unsafeSoftDeleteProductReviews =
      this.softDeleteProductReviews.bind(this) as any
    this.unsafeCreateReviewReplies = this.createReviewReplies.bind(this) as any
    this.unsafeDeleteReviewReplies = this.deleteReviewReplies.bind(this) as any

    const protectedMutation = async () => {
      fail(
        "Product review workflow methods must be used for mutations",
        MedusaError.Types.NOT_ALLOWED,
      )
    }
    for (const method of ["createProductReviews", "createReviewReplies"]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: protectedMutation,
      })
    }
    for (const method of [
      "updateProductReviews",
      "updateReviewReplies",
      "deleteProductReviews",
      "deleteReviewReplies",
      "softDeleteReviewReplies",
    ]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: protectedMutation,
      })
    }
  }

  async createPendingReview(input: CreatePendingReviewInput) {
    if (
      input.verification !== "unverified" &&
      input.verification !== "verified_purchase"
    ) {
      fail("Product review verification state is unsupported")
    }

    return this.unsafeCreateProductReviews({
      display_name: requiredText("Product review display name", input.display_name, 120),
      text: requiredText("Product review text", input.text, 4_000),
      state: "pending",
      verification: input.verification,
      submitted_at: validDate("Product review submission", input.submitted_at),
      revision: 0,
      moderated_by: null,
      moderated_at: null,
      rejection_reason: null,
    })
  }

  async moderateReview(input: ModerateReviewInput) {
    const review = await this.retrieveProductReview(input.id)
    assertExpectedRevision(review, input.expected_revision)
    if (review.state !== "pending") {
      fail(
        "Only a pending product review can be moderated",
        MedusaError.Types.CONFLICT,
      )
    }
    const rejectionReason =
      input.decision === "rejected"
        ? requiredText("Product review rejection reason", input.rejection_reason ?? "", 1_000)
        : null

    return this.unsafeUpdateProductReviews({
      id: review.id,
      state: input.decision,
      revision: review.revision + 1,
      moderated_by: requiredText("Product review moderator", input.actor_id, 128),
      moderated_at: validDate("Product review moderation", input.occurred_at),
      rejection_reason: rejectionReason,
    })
  }

  async addOfficialReply(input: AddOfficialReplyInput) {
    const review = await this.retrieveProductReview(input.review_id, {
      relations: ["replies"],
    })
    assertExpectedRevision(review, input.expected_revision)
    if (review.state !== "approved") {
      fail(
        "Official replies require an approved product review",
        MedusaError.Types.CONFLICT,
      )
    }
    if (review.replies?.length) {
      fail(
        "A product review can have only one official reply",
        MedusaError.Types.CONFLICT,
      )
    }
    const actorId = requiredText("Official reply actor", input.actor_id, 128)
    const occurredAt = validDate("Official reply", input.occurred_at)
    const reply = await this.unsafeCreateReviewReplies({
      product_review_id: review.id,
      text: requiredText("Official reply text", input.text, 2_000),
      replied_by: actorId,
      replied_at: occurredAt,
    })
    try {
      const updatedReview = await this.unsafeUpdateProductReviews({
        id: review.id,
        revision: review.revision + 1,
      })
      return { review: updatedReview, reply }
    } catch (error) {
      await this.unsafeDeleteReviewReplies([reply.id])
      throw error
    }
  }

  async softDeleteReview(id: string) {
    await this.retrieveProductReview(id)
    return this.unsafeSoftDeleteProductReviews([id])
  }

  async listApprovedPublicReviews(ids: string[]): Promise<CatalogReviewDto[]> {
    if (!ids.length) return []
    const reviews = await this.listProductReviews(
      { id: ids, state: "approved" },
      {
        relations: ["replies"],
        order: { submitted_at: "DESC", id: "ASC" },
      },
    )

    return reviews.map((review: any) => {
      const reply = review.replies?.[0]
      return {
        id: review.id,
        displayName: review.display_name,
        text: review.text,
        createdAt: toIsoString(review.submitted_at),
        verification: review.verification,
        officialReply: reply
          ? {
              text: reply.text,
              createdAt: toIsoString(reply.replied_at),
            }
          : null,
      }
    })
  }

  async snapshotReviewState(id: string): Promise<ProductReviewSnapshot> {
    const review = await this.retrieveProductReview(id)
    return {
      id: review.id,
      state: review.state,
      revision: review.revision,
      moderated_by: review.moderated_by ?? null,
      moderated_at: review.moderated_at ?? null,
      rejection_reason: review.rejection_reason ?? null,
    }
  }

  async restoreReviewState(snapshot: ProductReviewSnapshot) {
    return this.unsafeUpdateProductReviews(snapshot)
  }

  async removeOfficialReplyForCompensation(input: {
    review_id: string
    reply_id: string
    expected_revision: number
  }) {
    const review = await this.retrieveProductReview(input.review_id)
    if (review.revision !== input.expected_revision + 1) {
      fail(
        "Official reply compensation revision does not match",
        MedusaError.Types.NOT_ALLOWED,
      )
    }
    await this.unsafeDeleteReviewReplies([input.reply_id])
    return this.unsafeUpdateProductReviews({
      id: review.id,
      revision: input.expected_revision,
    })
  }
}

export default ProductReviewModuleService
