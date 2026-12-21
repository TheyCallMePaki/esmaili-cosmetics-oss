import { model } from "@medusajs/framework/utils"

export type AuditIdentifiers = Record<
  string,
  string | number | boolean | null
>

export const AuditEvent = model
  .define("audit_event", {
    id: model.id({ prefix: "audit" }).primaryKey(),
    actor_id: model.text(),
    action: model.text(),
    target_type: model.text(),
    target_id: model.text(),
    occurred_at: model.dateTime(),
    import_run_id: model.text().nullable(),
    digest_sha256: model.text().nullable(),
    before_identifiers: model.json<AuditIdentifiers>(),
    after_identifiers: model.json<AuditIdentifiers>(),
    idempotency_key: model.text(),
  })
  .indexes([
    {
      name: "IDX_audit_event_idempotency_key_unique",
      on: ["idempotency_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_audit_event_import_run",
      on: ["import_run_id"],
      where: "deleted_at IS NULL AND import_run_id IS NOT NULL",
    },
  ])

export default AuditEvent
