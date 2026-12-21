import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { OPERATIONS_MODULE } from ".."
import { AuditEvent } from "../models/audit-event"
import OperationsModuleService from "../service"

moduleIntegrationTestRunner<OperationsModuleService>({
  moduleName: OPERATIONS_MODULE,
  moduleModels: [AuditEvent],
  resolve: "./src/modules/operations",
  testSuite: ({ service }) => {
    describe("OperationsModuleService", () => {
      it("records one compact immutable event per idempotency key", async () => {
        const input = {
          actor_id: "user_admin",
          action: "catalog.import.confirm",
          target_type: "import_run",
          target_id: "irun_test",
          occurred_at: new Date("2026-09-12T00:00:00.000Z"),
          import_run_id: "irun_test",
          digest_sha256: "a".repeat(64),
          before_identifiers: { status: "preview" },
          after_identifiers: { status: "confirmed", created: 1 },
          idempotency_key: "catalog.import.confirm:irun_test",
        }

        const first = await service.recordAuditEvent(input)
        const replay = await service.recordAuditEvent(input)

        expect(replay.id).toBe(first.id)
        expect(await service.listAuditEvents()).toEqual([
          expect.objectContaining(input),
        ])
        expect(first).not.toHaveProperty("bytes")
        await expect(
          service.updateAuditEvents({ id: first.id, action: "tampered" }),
        ).rejects.toThrow(/immutable/i)
        await expect(service.deleteAuditEvents(first.id)).rejects.toThrow(/immutable/i)
      })

      it("rejects missing actors, malformed digests, and raw-file shaped identifiers", async () => {
        const base = {
          actor_id: "user_admin",
          action: "catalog.import.confirm",
          target_type: "import_run",
          target_id: "irun_test",
          occurred_at: new Date(),
          import_run_id: "irun_test",
          digest_sha256: "a".repeat(64),
          before_identifiers: { status: "preview" },
          after_identifiers: { status: "confirmed" },
          idempotency_key: "catalog.import.confirm:irun_test",
        }

        await expect(
          service.recordAuditEvent({ ...base, actor_id: "" }),
        ).rejects.toThrow(/actor/i)
        await expect(
          service.recordAuditEvent({ ...base, digest_sha256: "not-a-digest" }),
        ).rejects.toThrow(/digest/i)
        await expect(
          service.recordAuditEvent({
            ...base,
            before_identifiers: { raw_file_bytes: "secret" },
          }),
        ).rejects.toThrow(/raw file/i)
      })
    })
  },
})

jest.setTimeout(300_000)
