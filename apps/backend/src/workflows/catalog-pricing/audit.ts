import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { OPERATIONS_MODULE } from "../../modules/operations"
import type OperationsModuleService from "../../modules/operations/service"

export type RecordPricingAuditInput = {
  actor_id: string
  occurred_at: Date | string
  rule_version_id: string
  before_identifiers: Record<string, string | number | boolean | null>
  after_identifiers: Record<string, string | number | boolean | null>
  idempotency_key: string
}

export const recordPricingActivationAuditStep = createStep(
  "record-pricing-activation-audit",
  async (input: RecordPricingAuditInput, { container }) => {
    const service =
      container.resolve<OperationsModuleService>(OPERATIONS_MODULE)
    const [existing] = await service.listAuditEvents({
      idempotency_key: input.idempotency_key,
    })
    const event = await service.recordAuditEvent({
      actor_id: input.actor_id,
      action: "catalog.pricing.activate",
      target_type: "pricing_rule_version",
      target_id: input.rule_version_id,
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
