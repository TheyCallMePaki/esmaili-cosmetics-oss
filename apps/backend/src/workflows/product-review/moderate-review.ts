import type { ReviewState } from "@esmaili/catalog-domain"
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

type ModerationDecision = Extract<ReviewState, "approved" | "rejected">

export type ModerateReviewWorkflowInput = {
  review_id: string
  decision: ModerationDecision
  expected_revision: number
  rejection_reason: string | null
  actor_id: string
  occurred_at: Date | string
  audit_event: ProductReviewAuditEventInput
}

const moderateReviewStep = createStep(
  "moderate-review",
  async (input: ModerateReviewWorkflowInput, { container }) => {
    try {
      const service =
        container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
      const snapshot = await service.snapshotReviewState(input.review_id)
      const review = await service.moderateReview({
        id: input.review_id,
        decision: input.decision,
        expected_revision: input.expected_revision,
        rejection_reason: input.rejection_reason,
        actor_id: input.actor_id,
        occurred_at: input.occurred_at,
      })
      return new StepResponse(
        {
          reviewId: review.id,
          state: review.state,
          revision: review.revision,
          moderatedBy: review.moderated_by,
        },
        snapshot,
      )
    } catch (error) {
      rethrowProductReviewWorkflowError(error)
    }
  },
  async (snapshot, { container }) => {
    if (!snapshot) return
    const service =
      container.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
    await service.restoreReviewState(snapshot)
  },
)

export const moderateReviewWorkflow = createWorkflow(
  "moderate-review",
  (input: ModerateReviewWorkflowInput) => {
    const lockInput = transform({ input }, ({ input: request }) => ({
      key: `product-review:${request.review_id}`,
      timeout: 30,
      ttl: 60,
    }))
    acquireLockStep(lockInput)
    const moderated = moderateReviewStep(input)
    const auditInput = transform({ input, moderated }, (data) => ({
      actor_id: data.input.actor_id,
      occurred_at: data.input.occurred_at,
      action: data.input.audit_event.action,
      expected_action: `catalog.review.${data.input.decision === "approved" ? "approve" : "reject"}` as const,
      target_type: data.input.audit_event.target_type,
      expected_target_type: "product_review" as const,
      target_id: data.input.audit_event.target_id,
      expected_target_id: data.input.review_id,
      before_identifiers: {
        state: "pending",
        revision: data.input.expected_revision,
      },
      after_identifiers: {
        state: data.moderated.state,
        revision: data.moderated.revision,
        moderated_by: data.moderated.moderatedBy,
      },
      idempotency_key: `catalog.review.${data.input.decision}:${data.moderated.reviewId}:${data.moderated.revision}`,
    }))
    const auditEventId = recordProductReviewAuditStep(auditInput)
    const releaseInput = transform({ input }, ({ input: request }) => ({
      key: `product-review:${request.review_id}`,
    }))
    releaseLockStep(releaseInput)
    const output = transform({ moderated, auditEventId }, (data) => ({
      ...data.moderated,
      auditEventId: data.auditEventId,
    }))
    return new WorkflowResponse(output)
  },
)
