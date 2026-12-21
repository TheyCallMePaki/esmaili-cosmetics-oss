import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import { AuditEvent, type AuditIdentifiers } from "./models/audit-event"

const OperationsServiceBase = MedusaService({ AuditEvent })

type RecordAuditEventInput = {
  actor_id: string
  action: string
  target_type: string
  target_id: string
  occurred_at: Date | string
  import_run_id?: string | null
  digest_sha256?: string | null
  before_identifiers: AuditIdentifiers
  after_identifiers: AuditIdentifiers
  idempotency_key: string
}

const forbiddenIdentifierKey = /(^|_)(bytes?|raw|content|payload|original_values?|source_file)($|_)/iu

class OperationsModuleService extends OperationsServiceBase {
  private readonly unsafeCreateAuditEvents: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeDeleteAuditEvents: (
    data: any,
    ...rest: any[]
  ) => Promise<any>

  constructor(...args: any[]) {
    super(...args)
    this.unsafeCreateAuditEvents = this.createAuditEvents.bind(this) as (
      data: any,
      ...rest: any[]
    ) => Promise<any>
    this.unsafeDeleteAuditEvents = this.deleteAuditEvents.bind(this) as (
      data: any,
      ...rest: any[]
    ) => Promise<any>

    const immutable = async () => {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Audit events are immutable",
      )
    }
    const createOnlyThroughWriter = async () => {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Audit events must be created through recordAuditEvent",
      )
    }
    Object.defineProperty(this, "createAuditEvents", {
      configurable: true,
      value: createOnlyThroughWriter,
    })
    for (const method of [
      "updateAuditEvents",
      "deleteAuditEvents",
      "softDeleteAuditEvents",
    ]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: immutable,
      })
    }
  }

  private validateIdentifiers(
    name: string,
    identifiers: AuditIdentifiers,
  ) {
    if (
      !identifiers ||
      typeof identifiers !== "object" ||
      Array.isArray(identifiers) ||
      Object.keys(identifiers).length > 32
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${name} must be a compact identifier object`,
      )
    }
    for (const [key, value] of Object.entries(identifiers)) {
      if (forbiddenIdentifierKey.test(key)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Audit identifiers must not include raw file data",
        )
      }
      if (
        !["string", "number", "boolean"].includes(typeof value) &&
        value !== null
      ) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `${name} values must be scalar identifiers`,
        )
      }
      if (typeof value === "string" && value.length > 256) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `${name} string values are too large`,
        )
      }
    }
  }

  async recordAuditEvent(input: RecordAuditEventInput) {
    for (const [name, value] of Object.entries({
      actor: input.actor_id,
      action: input.action,
      target_type: input.target_type,
      target_id: input.target_id,
      idempotency_key: input.idempotency_key,
    })) {
      if (!value?.trim()) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Audit event requires ${name}`,
        )
      }
    }
    const occurredAt = new Date(input.occurred_at)
    if (Number.isNaN(occurredAt.valueOf())) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Audit event requires a valid timestamp",
      )
    }
    if (
      input.digest_sha256 != null &&
      !/^[a-f0-9]{64}$/u.test(input.digest_sha256)
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Audit event digest must be lowercase SHA-256",
      )
    }
    this.validateIdentifiers("before_identifiers", input.before_identifiers)
    this.validateIdentifiers("after_identifiers", input.after_identifiers)

    const [existing] = await this.listAuditEvents({
      idempotency_key: input.idempotency_key,
    })
    if (existing) {
      const sameEvent =
        existing.actor_id === input.actor_id &&
        existing.action === input.action &&
        existing.target_type === input.target_type &&
        existing.target_id === input.target_id &&
        (existing.import_run_id ?? null) === (input.import_run_id ?? null) &&
        (existing.digest_sha256 ?? null) === (input.digest_sha256 ?? null)
      if (!sameEvent) {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "Audit event idempotency key is already used by different facts",
        )
      }
      return existing
    }

    return this.unsafeCreateAuditEvents({
      ...input,
      occurred_at: occurredAt,
      import_run_id: input.import_run_id ?? null,
      digest_sha256: input.digest_sha256 ?? null,
    })
  }

  async removeAuditEventForCompensation(input: {
    id: string
    idempotency_key: string
  }) {
    const event = await this.retrieveAuditEvent(input.id)
    if (event.idempotency_key !== input.idempotency_key) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Audit compensation key does not match",
      )
    }
    return this.unsafeDeleteAuditEvents(input.id)
  }
}

export default OperationsModuleService
