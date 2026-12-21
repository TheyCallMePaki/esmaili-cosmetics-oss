import { Buffer } from "node:buffer"
import type { MediaPurpose, MediaSourceType, PackagingMatchChecklist } from "../../modules/catalog-media/models/media-asset"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { createFilesystemMediaStorageFromEnvironment } from "../../lib/catalog-media/filesystem-storage"
import {
  createMediaDerivatives,
  inspectAndCleanImage,
  MAX_MEDIA_UPLOAD_BYTES,
} from "../../lib/catalog-media/image-inspection"
import { CATALOG_MEDIA_MODULE } from "../../modules/catalog-media"
import type CatalogMediaModuleService from "../../modules/catalog-media/service"
import type { DerivativeRecordInput } from "../../modules/catalog-media/service"
import {
  type CatalogMediaAuditEventInput,
  recordCatalogMediaAuditStep,
} from "./audit"
import { rethrowCatalogMediaWorkflowError } from "./errors"

const unexpectedWorkflowFailure = (message: string, errors: unknown[]) =>
  Object.assign(
    new MedusaError(MedusaError.Types.UNEXPECTED_STATE, message),
    { cause: new AggregateError(errors, message) },
  )

export type ProcessMediaInput = {
  product_id: string
  product_variant_id: string | null
  purpose: MediaPurpose
  alt_text: string
  sort_order: number
  source_type: MediaSourceType
  source_url: string | null
  store_owned_reference: string | null
  permission_basis: string
  packaging_match_checklist: PackagingMatchChecklist
  source_bytes_base64: string
  actor_id: string
  occurred_at: Date | string
  audit_event: CatalogMediaAuditEventInput & {
    action: "catalog.media.process"
    target_type: "product"
  }
}

type ProcessedMediaResult = {
  assetId: string
  productId: string
  productVariantId: string | null
  state: "editing"
  revision: number
  originalDigestSha256: string
  masterDigestSha256: string
  masterStorageKey: string
  derivativeCount: number
}

type ProcessMediaCompensation = {
  assetId: string
  originalDigestSha256: string
  storageKeys: string[]
}

const decodeCanonicalBase64 = (encoded: string) => {
  const maximumLength = Math.ceil(MAX_MEDIA_UPLOAD_BYTES / 3) * 4
  if (
    typeof encoded !== "string" ||
    encoded.length === 0 ||
    encoded.length > maximumLength ||
    encoded.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/u.test(encoded)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog media source bytes must be canonical bounded base64",
    )
  }
  const bytes = Buffer.from(encoded, "base64")
  if (bytes.toString("base64") !== encoded) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog media source bytes must be canonical bounded base64",
    )
  }
  return bytes
}

const validateProductIdentity = async (
  container: MedusaContainer,
  productId: string,
  productVariantId: string | null,
) => {
  const productService = container.resolve(Modules.PRODUCT) as any
  await productService.retrieveProduct(productId)
  if (!productVariantId) return
  const variant = await productService.retrieveProductVariant(productVariantId)
  if (variant.product_id !== productId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog media variant does not belong to the selected product",
    )
  }
}

const removeStoredMedia = async (storageKeys: string[]) => {
  const storage = createFilesystemMediaStorageFromEnvironment()
  const failures: unknown[] = []
  for (const key of [...storageKeys].reverse()) {
    try {
      await storage.delete(key)
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length) {
    throw unexpectedWorkflowFailure(
      "Catalog media file cleanup failed",
      failures,
    )
  }
}

const rollbackProcessedMedia = async (
  container: MedusaContainer,
  compensation: ProcessMediaCompensation,
) => {
  await removeStoredMedia(compensation.storageKeys)
  const service =
    container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
  await service.removeAssetForCompensation({
    id: compensation.assetId,
    original_digest_sha256: compensation.originalDigestSha256,
  })
}

const processMediaStep = createStep<
  ProcessMediaInput,
  ProcessedMediaResult,
  ProcessMediaCompensation
>(
  "process-media",
  async (input, { container }) => {
    try {
      await validateProductIdentity(
        container,
        input.product_id,
        input.product_variant_id,
      )
      const bytes = decodeCanonicalBase64(input.source_bytes_base64)
      const cleaned = await inspectAndCleanImage(bytes)
      const generated = await createMediaDerivatives(cleaned.masterBytes)
      const service =
        container.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
      const storage = createFilesystemMediaStorageFromEnvironment()
      const asset = await service.createSourceRecord({
        product_id: input.product_id,
        product_variant_id: input.product_variant_id,
        purpose: input.purpose,
        alt_text: input.alt_text,
        sort_order: input.sort_order,
        source_type: input.source_type,
        source_url: input.source_url,
        store_owned_reference: input.store_owned_reference,
        permission_basis: input.permission_basis,
        original_digest_sha256: cleaned.originalDigestSha256,
        packaging_match_checklist: input.packaging_match_checklist,
        actor_id: input.actor_id,
        recorded_at: input.occurred_at,
      })
      const directory = `catalog-media/${asset.id}/${cleaned.masterDigestSha256}`
      const masterStorageKey = `${directory}/master.webp`
      const storedKeys: string[] = []

      try {
        await storage.put(masterStorageKey, cleaned.masterBytes)
        storedKeys.push(masterStorageKey)
        const derivatives: DerivativeRecordInput[] = []
        for (const derivative of generated) {
          const storageKey = `${directory}/${derivative.width}.${derivative.format}`
          await storage.put(storageKey, derivative.bytes)
          storedKeys.push(storageKey)
          derivatives.push({
            format: derivative.format,
            width: derivative.width,
            height: derivative.height,
            mime_type: derivative.mimeType,
            byte_size: derivative.byteSize,
            digest_sha256: derivative.digestSha256,
            storage_key: storageKey,
            master_digest_sha256: cleaned.masterDigestSha256,
          })
        }
        const processed = await service.completeProcessing({
          id: asset.id,
          expected_revision: asset.revision,
          expected_original_digest_sha256: cleaned.originalDigestSha256,
          master_digest_sha256: cleaned.masterDigestSha256,
          master_storage_key: masterStorageKey,
          master_width: cleaned.width,
          master_height: cleaned.height,
          actor_id: input.actor_id,
          processed_at: input.occurred_at,
          derivatives,
        })
        const result: ProcessedMediaResult = {
          assetId: processed.id,
          productId: processed.product_id,
          productVariantId: processed.product_variant_id ?? null,
          state: "editing",
          revision: processed.revision,
          originalDigestSha256: processed.original_digest_sha256,
          masterDigestSha256: processed.master_digest_sha256,
          masterStorageKey: processed.master_storage_key,
          derivativeCount: derivatives.length,
        }
        return new StepResponse(result, {
          assetId: asset.id,
          originalDigestSha256: cleaned.originalDigestSha256,
          storageKeys: storedKeys,
        })
      } catch (error) {
        try {
          await rollbackProcessedMedia(container, {
            assetId: asset.id,
            originalDigestSha256: cleaned.originalDigestSha256,
            storageKeys: storedKeys,
          })
        } catch (cleanupError) {
          throw unexpectedWorkflowFailure(
            "Catalog media processing and cleanup both failed",
            [error, cleanupError],
          )
        }
        throw error
      }
    } catch (error) {
      rethrowCatalogMediaWorkflowError(error)
    }
  },
  async (compensation, { container }) => {
    if (!compensation) return
    await rollbackProcessedMedia(container, compensation)
  },
)

export const processMediaWorkflow = createWorkflow(
  "process-media",
  (input: ProcessMediaInput) => {
    const processed = processMediaStep(input)
    const auditInput = transform({ input, processed }, (data) => ({
      actor_id: data.input.actor_id,
      occurred_at: data.input.occurred_at,
      action: data.input.audit_event.action,
      expected_action: "catalog.media.process" as const,
      target_type: data.input.audit_event.target_type,
      expected_target_type: "product" as const,
      target_id: data.input.audit_event.target_id,
      expected_target_id: data.input.product_id,
      digest_sha256: data.processed.masterDigestSha256,
      before_identifiers: {
        product_id: data.input.product_id,
        state: "missing",
      },
      after_identifiers: {
        asset_id: data.processed.assetId,
        state: data.processed.state,
        revision: data.processed.revision,
        derivative_count: data.processed.derivativeCount,
      },
      idempotency_key: `catalog.media.process:${data.processed.assetId}:${data.processed.revision}`,
    }))
    const auditEventId = recordCatalogMediaAuditStep(auditInput)
    const output = transform({ processed, auditEventId }, (data) => ({
      ...data.processed,
      auditEventId: data.auditEventId,
    }))
    return new WorkflowResponse(output)
  },
)
