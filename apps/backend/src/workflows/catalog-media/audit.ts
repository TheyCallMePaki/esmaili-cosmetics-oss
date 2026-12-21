import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { OPERATIONS_MODULE } from "../../modules/operations"
import type OperationsModuleService from "../../modules/operations/service"

export type CatalogMediaAuditAction =
  | "catalog.media.process"
  | "catalog.media.submit-review"
  | "catalog.media.reject"
  | "catalog.media.approve"

export type CatalogMediaAuditEventInput = {
  action: CatalogMediaAuditAction
  target_type: "product" | "media_asset"
  target_id: string
}

export type RecordCatalogMediaAuditInput = {
  actor_id: string
  occurred_at: Date | string
  action: CatalogMediaAuditAction
  expected_action: CatalogMediaAuditAction
  target_type: "product" | "media_asset"
  expected_target_type: "product" | "media_asset"
  target_id: string
  expected_target_id: string
  digest_sha256: string
  before_identifiers: Record<string, string | number | boolean | null>
  after_identifiers: Record<string, string | number | boolean | null>
  idempotency_key: string
}

export const recordCatalogMediaAuditStep = createStep(
  "record-catalog-media-audit",
  async (input: RecordCatalogMediaAuditInput, { container }) => {
    if (
      input.action !== input.expected_action ||
      input.target_type !== input.expected_target_type ||
      input.target_id !== input.expected_target_id
    ) {
      return StepResponse.permanentFailure(
        "Catalog media audit target must match the workflow mutation",
      )
    }
    const operationsService =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    const [existing] = await operationsService.listAuditEvents({
      idempotency_key: input.idempotency_key,
    })
    const event = await operationsService.recordAuditEvent({
      actor_id: input.actor_id,
      action: input.action,
      target_type: input.target_type,
      target_id: input.target_id,
      occurred_at: input.occurred_at,
      digest_sha256: input.digest_sha256,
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
    const operationsService =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    await operationsService.removeAuditEventForCompensation({
      id: event.id,
      idempotency_key: event.idempotencyKey,
    })
  },
)
