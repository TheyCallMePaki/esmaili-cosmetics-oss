import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_MEDIA_MODULE } from "../../modules/catalog-media"
import type CatalogMediaModuleService from "../../modules/catalog-media/service"
import {
  type CatalogMediaAuditEventInput,
  recordCatalogMediaAuditStep,
} from "./audit"
import { rethrowCatalogMediaWorkflowError } from "./errors"

export type ApproveMediaInput = {
  asset_id: string
  expected_revision: number
  expected_master_digest_sha256: string
  actor_id: string
  occurred_at: Date | string
  audit_event: CatalogMediaAuditEventInput & {
    action: "catalog.media.approve"
    target_type: "media_asset"
  }
}

const approveMediaStep = createStep(
  "approve-media",
  async (input: ApproveMediaInput, { container }) => {
    try {
      const service =
        container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
      const snapshot = await service.snapshotMediaState(input.asset_id)
      const asset = await service.approveReview({
        id: input.asset_id,
        expected_revision: input.expected_revision,
        expected_master_digest_sha256: input.expected_master_digest_sha256,
        actor_id: input.actor_id,
        approved_at: input.occurred_at,
      })
      return new StepResponse(
        {
          assetId: asset.id,
          state: "approved" as const,
          revision: asset.revision,
          masterDigestSha256: asset.master_digest_sha256,
          approvedAt: asset.approved_at,
          reviewedBy: asset.reviewed_by,
        },
        snapshot,
      )
    } catch (error) {
      rethrowCatalogMediaWorkflowError(error)
    }
  },
  async (snapshot, { container }) => {
    if (!snapshot) return
    const service =
      container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
    await service.restoreMediaState(snapshot)
  },
)

export const approveMediaWorkflow = createWorkflow(
  "approve-media",
  (input: ApproveMediaInput) => {
    const approved = approveMediaStep(input)
    const auditInput = transform({ input, approved }, (data) => ({
      actor_id: data.input.actor_id,
      occurred_at: data.input.occurred_at,
      action: data.input.audit_event.action,
      expected_action: "catalog.media.approve" as const,
      target_type: data.input.audit_event.target_type,
      expected_target_type: "media_asset" as const,
      target_id: data.input.audit_event.target_id,
      expected_target_id: data.input.asset_id,
      digest_sha256: data.approved.masterDigestSha256,
      before_identifiers: {
        state: "review",
        revision: data.input.expected_revision,
      },
      after_identifiers: {
        state: data.approved.state,
        revision: data.approved.revision,
        reviewed_by: data.approved.reviewedBy,
      },
      idempotency_key: `catalog.media.approve:${data.approved.assetId}:${data.approved.revision}`,
    }))
    const auditEventId = recordCatalogMediaAuditStep(auditInput)
    const output = transform({ approved, auditEventId }, (data) => ({
      ...data.approved,
      auditEventId: data.auditEventId,
    }))
    return new WorkflowResponse(output)
  },
)
