import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { OPERATIONS_MODULE } from "../../modules/operations"
import type OperationsModuleService from "../../modules/operations/service"

export type ProductReviewAuditAction =
  | "catalog.review.approve"
  | "catalog.review.reject"
  | "catalog.review.reply"

export type ProductReviewAuditEventInput = {
  action: ProductReviewAuditAction
  target_type: "product_review"
  target_id: string
}

export type RecordProductReviewAuditInput = {
  actor_id: string
  occurred_at: Date | string
  action: ProductReviewAuditAction
  expected_action: ProductReviewAuditAction
  target_type: "product_review"
  expected_target_type: "product_review"
  target_id: string
  expected_target_id: string
  before_identifiers: Record<string, string | number | boolean | null>
  after_identifiers: Record<string, string | number | boolean | null>
  idempotency_key: string
}

export const recordProductReviewAuditStep = createStep(
  "record-product-review-audit",
  async (input: RecordProductReviewAuditInput, { container }) => {
    if (
      input.action !== input.expected_action ||
      input.target_type !== input.expected_target_type ||
      input.target_id !== input.expected_target_id
    ) {
      return StepResponse.permanentFailure(
        "Product review audit target must match the workflow mutation",
      )
    }
    const service =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    const [existing] = await service.listAuditEvents({
      idempotency_key: input.idempotency_key,
    })
    const event = await service.recordAuditEvent({
      actor_id: input.actor_id,
      action: input.action,
      target_type: input.target_type,
      target_id: input.target_id,
      occurred_at: input.occurred_at,
      before_identifiers: input.before_identifiers,
      after_identifiers: input.after_identifiers,
      idempotency_key: input.idempotency_key,
    })
    return new StepResponse(
      event.id,
      existing
        ? null
        : { id: event.id, idempotencyKey: input.idempotency_key },
    )
  },
  async (
    event: { id: string; idempotencyKey: string } | null,
    { container },
  ) => {
    if (!event) return
    const service =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    await service.removeAuditEventForCompensation({
      id: event.id,
      idempotency_key: event.idempotencyKey,
    })
  },
)
