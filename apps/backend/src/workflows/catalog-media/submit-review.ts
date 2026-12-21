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

type ReviewTransitionBase = {
  asset_id: string
  expected_revision: number
  expected_master_digest_sha256: string
  actor_id: string
  occurred_at: Date | string
}

export type SubmitMediaReviewInput = ReviewTransitionBase & {
  audit_event: CatalogMediaAuditEventInput & {
    action: "catalog.media.submit-review"
    target_type: "media_asset"
  }
}

export type RejectMediaInput = ReviewTransitionBase & {
  rejection_reason: string
  audit_event: CatalogMediaAuditEventInput & {
    action: "catalog.media.reject"
    target_type: "media_asset"
  }
}

type TransitionResult = {
  assetId: string
  state: "review" | "editing"
  revision: number
  masterDigestSha256: string
}

const submitMediaReviewStep = createStep(
  "submit-media-review",
  async (input: SubmitMediaReviewInput, { container }) => {
    try {
      const service =
        container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
      const snapshot = await service.snapshotMediaState(input.asset_id)
      const asset = await service.submitForReview({
        id: input.asset_id,
        expected_revision: input.expected_revision,
        expected_master_digest_sha256: input.expected_master_digest_sha256,
        actor_id: input.actor_id,
        submitted_at: input.occurred_at,
      })
      const result: TransitionResult = {
        assetId: asset.id,
        state: "review",
        revision: asset.revision,
        masterDigestSha256: asset.master_digest_sha256,
      }
      return new StepResponse(result, snapshot)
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

const rejectMediaStep = createStep(
  "reject-media",
  async (input: RejectMediaInput, { container }) => {
    try {
      const service =
        container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
      const snapshot = await service.snapshotMediaState(input.asset_id)
      const asset = await service.rejectReview({
        id: input.asset_id,
        expected_revision: input.expected_revision,
        expected_master_digest_sha256: input.expected_master_digest_sha256,
        rejection_reason: input.rejection_reason,
        actor_id: input.actor_id,
        reviewed_at: input.occurred_at,
      })
      const result: TransitionResult = {
        assetId: asset.id,
        state: "editing",
        revision: asset.revision,
        masterDigestSha256: asset.master_digest_sha256,
      }
      return new StepResponse(result, snapshot)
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

export const submitMediaReviewWorkflow = createWorkflow(
  "submit-media-review",
  (input: SubmitMediaReviewInput) => {
    const transitioned = submitMediaReviewStep(input)
    const auditInput = transform({ input, transitioned }, (data) => ({
      actor_id: data.input.actor_id,
      occurred_at: data.input.occurred_at,
      action: data.input.audit_event.action,
      expected_action: "catalog.media.submit-review" as const,
      target_type: data.input.audit_event.target_type,
      expected_target_type: "media_asset" as const,
      target_id: data.input.audit_event.target_id,
      expected_target_id: data.input.asset_id,
      digest_sha256: data.transitioned.masterDigestSha256,
      before_identifiers: {
        state: "editing",
        revision: data.input.expected_revision,
      },
      after_identifiers: {
        state: data.transitioned.state,
        revision: data.transitioned.revision,
      },
      idempotency_key: `catalog.media.submit-review:${data.transitioned.assetId}:${data.transitioned.revision}`,
    }))
    const auditEventId = recordCatalogMediaAuditStep(auditInput)
    const output = transform({ transitioned, auditEventId }, (data) => ({
      ...data.transitioned,
      auditEventId: data.auditEventId,
    }))
    return new WorkflowResponse(output)
  },
)

export const rejectMediaWorkflow = createWorkflow(
  "reject-media",
  (input: RejectMediaInput) => {
    const transitioned = rejectMediaStep(input)
    const auditInput = transform({ input, transitioned }, (data) => ({
      actor_id: data.input.actor_id,
      occurred_at: data.input.occurred_at,
      action: data.input.audit_event.action,
      expected_action: "catalog.media.reject" as const,
      target_type: data.input.audit_event.target_type,
      expected_target_type: "media_asset" as const,
      target_id: data.input.audit_event.target_id,
      expected_target_id: data.input.asset_id,
      digest_sha256: data.transitioned.masterDigestSha256,
      before_identifiers: {
        state: "review",
        revision: data.input.expected_revision,
      },
      after_identifiers: {
        state: data.transitioned.state,
        revision: data.transitioned.revision,
      },
      idempotency_key: `catalog.media.reject:${data.transitioned.assetId}:${data.transitioned.revision}`,
    }))
    const auditEventId = recordCatalogMediaAuditStep(auditInput)
    const output = transform({ transitioned, auditEventId }, (data) => ({
      ...data.transitioned,
      auditEventId: data.auditEventId,
    }))
    return new WorkflowResponse(output)
  },
)
