import {
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { PRODUCT_REVIEW_MODULE } from "../../modules/product-review"
import type ProductReviewModuleService from "../../modules/product-review/service"
import {
  type ProductReviewAuditEventInput,
  recordProductReviewAuditStep,
} from "./audit"
import { rethrowProductReviewWorkflowError } from "./errors"

export type ReplyToReviewWorkflowInput = {
  review_id: string
  expected_revision: number
  text: string
  actor_id: string
  occurred_at: Date | string
  audit_event: ProductReviewAuditEventInput & {
    action: "catalog.review.reply"
  }
}

const replyToReviewStep = createStep(
  "reply-to-review",
  async (input: ReplyToReviewWorkflowInput, { container }) => {
    try {
      const service =
        container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
      const result = await service.addOfficialReply({
        review_id: input.review_id,
        expected_revision: input.expected_revision,
        text: input.text,
        actor_id: input.actor_id,
        occurred_at: input.occurred_at,
      })
      return new StepResponse(
        {
          reviewId: result.review.id,
          replyId: result.reply.id,
          revision: result.review.revision,
          text: result.reply.text,
          repliedBy: result.reply.replied_by,
          repliedAt: result.reply.replied_at,
        },
        {
          reviewId: result.review.id,
          replyId: result.reply.id,
          expectedRevision: input.expected_revision,
        },
      )
    } catch (error) {
      rethrowProductReviewWorkflowError(error)
    }
  },
  async (result, { container }) => {
    if (!result) return
    const service =
      container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
    await service.removeOfficialReplyForCompensation({
      review_id: result.reviewId,
      reply_id: result.replyId,
      expected_revision: result.expectedRevision,
    })
  },
)

export const replyToReviewWorkflow = createWorkflow(
  "reply-to-review",
  (input: ReplyToReviewWorkflowInput) => {
    const lockInput = transform({ input }, ({ input: request }) => ({
      key: `product-review:${request.review_id}`,
      timeout: 30,
      ttl: 60,
    }))
    acquireLockStep(lockInput)
    const replied = replyToReviewStep(input)
    const auditInput = transform({ input, replied }, (data) => ({
      actor_id: data.input.actor_id,
      occurred_at: data.input.occurred_at,
      action: data.input.audit_event.action,
      expected_action: "catalog.review.reply" as const,
      target_type: data.input.audit_event.target_type,
      expected_target_type: "product_review" as const,
      target_id: data.input.audit_event.target_id,
      expected_target_id: data.input.review_id,
      before_identifiers: {
        state: "approved",
        revision: data.input.expected_revision,
      },
      after_identifiers: {
        state: "approved",
        revision: data.replied.revision,
        reply_id: data.replied.replyId,
        replied_by: data.replied.repliedBy,
      },
      idempotency_key: `catalog.review.reply:${data.replied.reviewId}:${data.replied.revision}`,
    }))
    const auditEventId = recordProductReviewAuditStep(auditInput)
    const releaseInput = transform({ input }, ({ input: request }) => ({
      key: `product-review:${request.review_id}`,
    }))
    releaseLockStep(releaseInput)
    const output = transform({ replied, auditEventId }, (data) => ({
      ...data.replied,
      auditEventId: data.auditEventId,
    }))
    return new WorkflowResponse(output)
  },
)
