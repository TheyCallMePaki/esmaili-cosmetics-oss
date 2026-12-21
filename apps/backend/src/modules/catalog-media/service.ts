import type { CatalogImageDto, MediaState } from "@esmaili/catalog-domain"
import { nextMediaState } from "@esmaili/catalog-domain"
import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import { APPROVED_MEDIA_WIDTHS } from "../../lib/catalog-media/image-inspection"
import { assertSafeMediaStorageKey } from "../../lib/catalog-media/filesystem-storage"
import {
  MediaAsset,
  type MediaPurpose,
  type MediaSourceType,
  type PackagingMatchChecklist,
} from "./models/media-asset"
import { MediaDerivative } from "./models/media-derivative"

const CatalogMediaServiceBase = MedusaService({ MediaAsset, MediaDerivative })

const DIGEST_PATTERN = /^[a-f0-9]{64}$/u
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u

type SourceRecordInput = {
  product_id: string
  product_variant_id: string | null
  purpose: MediaPurpose
  alt_text: string
  sort_order: number
  source_type: MediaSourceType
  source_url: string | null
  store_owned_reference: string | null
  permission_basis: string
  original_digest_sha256: string
  packaging_match_checklist: PackagingMatchChecklist
  actor_id: string
  recorded_at: Date | string
}

export type DerivativeRecordInput = {
  format: "avif" | "webp"
  width: number
  height: number
  mime_type: "image/avif" | "image/webp"
  byte_size: number
  digest_sha256: string
  storage_key: string
  master_digest_sha256: string
}

type MediaAssetSnapshot = {
  id: string
  state: MediaState
  revision: number
  reviewed_by: string | null
  reviewed_at: Date | string | null
  rejection_reason: string | null
  approved_at: Date | string | null
  review_submitted_by: string | null
  review_submitted_at: Date | string | null
  original_digest_sha256: string
  master_digest_sha256: string | null
  master_storage_key: string | null
  master_width: number | null
  master_height: number | null
  processed_by: string | null
  processed_at: Date | string | null
  derivatives: Array<{
    id: string
    approved_by: string | null
    approved_at: Date | string | null
  }>
}

const fail = (message: string, type = MedusaError.Types.INVALID_DATA): never => {
  throw new MedusaError(type, message)
}

const requiredText = (name: string, value: string, maximumLength: number) => {
  const normalized = value?.normalize("NFKC").trim()
  if (
    !normalized ||
    normalized.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(normalized)
  ) {
    fail(`${name} is missing, too long, or contains control characters`)
  }
  return normalized
}

const optionalText = (
  name: string,
  value: string | null,
  maximumLength: number,
) => (value == null ? null : requiredText(name, value, maximumLength))

const validDate = (name: string, value: Date | string) => {
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) fail(`${name} requires a valid timestamp`)
  return date
}

const validDigest = (name: string, value: string) => {
  if (!DIGEST_PATTERN.test(value)) fail(`${name} must be lowercase SHA-256`)
  return value
}

const validPositiveInteger = (name: string, value: number) => {
  if (!Number.isSafeInteger(value) || value <= 0) {
    fail(`${name} must be a positive safe integer`)
  }
  return value
}

const validateChecklist = (
  checklist: PackagingMatchChecklist,
): PackagingMatchChecklist => {
  if (!checklist || typeof checklist !== "object" || Array.isArray(checklist)) {
    fail("Packaging match checklist must be an object")
  }
  const requiredKeys = [
    "brand",
    "product_name",
    "variant_or_size",
    "packaging_version",
  ] as const
  if (requiredKeys.some((key) => typeof checklist[key] !== "boolean")) {
    fail("Packaging match checklist requires every explicit boolean decision")
  }
  const keys = Object.keys(checklist)
  if (keys.some((key) => ![...requiredKeys, "notes"].includes(key as any))) {
    fail("Packaging match checklist contains an unsupported field")
  }
  return {
    ...checklist,
    notes: optionalText("Packaging checklist notes", checklist.notes ?? null, 1_000) ??
      undefined,
  }
}

const assertExpectedRevision = (asset: any, expectedRevision: number) => {
  if (!Number.isSafeInteger(expectedRevision) || asset.revision !== expectedRevision) {
    fail("Catalog media revision no longer matches the reviewed state", MedusaError.Types.CONFLICT)
  }
}

const assertExpectedMaster = (asset: any, expectedDigest: string) => {
  validDigest("Expected master digest", expectedDigest)
  if (!asset.master_digest_sha256 || asset.master_digest_sha256 !== expectedDigest) {
    fail(
      "Catalog media master digest no longer matches the reviewed state",
      MedusaError.Types.CONFLICT,
    )
  }
}

const validateDerivativeSet = (
  assetId: string,
  masterDigest: string,
  derivatives: DerivativeRecordInput[],
) => {
  if (!derivatives.length) fail("Catalog media requires generated derivatives")
  const seen = new Set<string>()
  const formatsByWidth = new Map<number, Set<string>>()
  const heightByWidth = new Map<number, number>()

  for (const derivative of derivatives) {
    validPositiveInteger("Derivative width", derivative.width)
    validPositiveInteger("Derivative height", derivative.height)
    validPositiveInteger("Derivative byte size", derivative.byte_size)
    validDigest("Derivative digest", derivative.digest_sha256)
    validDigest("Derivative master digest", derivative.master_digest_sha256)
    assertSafeMediaStorageKey(derivative.storage_key)
    if (!APPROVED_MEDIA_WIDTHS.includes(derivative.width as any)) {
      fail("Catalog media derivative width is not approved")
    }
    if (derivative.master_digest_sha256 !== masterDigest) {
      fail("Catalog media derivative does not belong to the current master")
    }
    if (
      derivative.mime_type !==
      (derivative.format === "avif" ? "image/avif" : "image/webp")
    ) {
      fail("Catalog media derivative format and MIME type disagree")
    }
    if (
      !derivative.storage_key.startsWith(
        `catalog-media/${assetId}/${masterDigest}/`,
      )
    ) {
      fail("Catalog media derivative storage key does not match its asset and master")
    }
    const identity = `${derivative.width}:${derivative.format}`
    if (seen.has(identity)) fail("Catalog media derivative set contains a duplicate")
    seen.add(identity)
    const formats = formatsByWidth.get(derivative.width) ?? new Set<string>()
    formats.add(derivative.format)
    formatsByWidth.set(derivative.width, formats)
    const expectedHeight = heightByWidth.get(derivative.width)
    if (expectedHeight != null && expectedHeight !== derivative.height) {
      fail("Catalog media derivative pair has inconsistent dimensions")
    }
    heightByWidth.set(derivative.width, derivative.height)
  }

  for (const formats of formatsByWidth.values()) {
    if (!formats.has("avif") || !formats.has("webp") || formats.size !== 2) {
      fail("Every catalog media width requires one AVIF and one WebP derivative")
    }
  }
}

const assetSnapshot = (asset: any): MediaAssetSnapshot => ({
  id: asset.id,
  state: asset.state,
  revision: asset.revision,
  reviewed_by: asset.reviewed_by ?? null,
  reviewed_at: asset.reviewed_at ?? null,
  rejection_reason: asset.rejection_reason ?? null,
  approved_at: asset.approved_at ?? null,
  review_submitted_by: asset.review_submitted_by ?? null,
  review_submitted_at: asset.review_submitted_at ?? null,
  original_digest_sha256: asset.original_digest_sha256,
  master_digest_sha256: asset.master_digest_sha256 ?? null,
  master_storage_key: asset.master_storage_key ?? null,
  master_width: asset.master_width ?? null,
  master_height: asset.master_height ?? null,
  processed_by: asset.processed_by ?? null,
  processed_at: asset.processed_at ?? null,
  derivatives: (asset.derivatives ?? []).map((derivative: any) => ({
    id: derivative.id,
    approved_by: derivative.approved_by ?? null,
    approved_at: derivative.approved_at ?? null,
  })),
})

class CatalogMediaModuleService extends CatalogMediaServiceBase {
  private readonly unsafeCreateMediaAssets: (data: any) => Promise<any>
  private readonly unsafeCreateMediaDerivatives: (data: any) => Promise<any>
  private readonly unsafeUpdateMediaAssets: (data: any) => Promise<any>
  private readonly unsafeUpdateMediaDerivatives: (data: any) => Promise<any>
  private readonly unsafeDeleteMediaAssets: (data: any) => Promise<any>
  private readonly unsafeDeleteMediaDerivatives: (data: any) => Promise<any>

  constructor(...args: any[]) {
    super(...args)
    this.unsafeCreateMediaAssets = this.createMediaAssets.bind(this) as any
    this.unsafeCreateMediaDerivatives = this.createMediaDerivatives.bind(this) as any
    this.unsafeUpdateMediaAssets = this.updateMediaAssets.bind(this) as any
    this.unsafeUpdateMediaDerivatives = this.updateMediaDerivatives.bind(this) as any
    this.unsafeDeleteMediaAssets = this.deleteMediaAssets.bind(this) as any
    this.unsafeDeleteMediaDerivatives = this.deleteMediaDerivatives.bind(this) as any

    const protectedMutation = async () => {
      fail(
        "Catalog media mutations must use reviewed workflow methods",
        MedusaError.Types.NOT_ALLOWED,
      )
    }
    for (const method of ["createMediaAssets", "createMediaDerivatives"]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: protectedMutation,
      })
    }
    for (const method of [
      "updateMediaAssets",
      "updateMediaDerivatives",
      "deleteMediaAssets",
      "deleteMediaDerivatives",
      "softDeleteMediaAssets",
      "softDeleteMediaDerivatives",
    ]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: protectedMutation,
      })
    }
  }

  async createSourceRecord(input: SourceRecordInput) {
    const productId = requiredText("Product ID", input.product_id, 128)
    const productVariantId = optionalText(
      "Product variant ID",
      input.product_variant_id,
      128,
    )
    const altText = requiredText("Catalog media alt text", input.alt_text, 500)
    const permissionBasis = requiredText(
      "Catalog media permission basis",
      input.permission_basis,
      1_000,
    )
    const sourceUrl = optionalText("Catalog media source URL", input.source_url, 2_048)
    const storeReference = optionalText(
      "Catalog media store-owned reference",
      input.store_owned_reference,
      512,
    )
    if ((sourceUrl == null) === (storeReference == null)) {
      fail("Catalog media requires exactly one source reference")
    }
    if (sourceUrl) {
      const parsed = (() => {
        try {
          return new URL(sourceUrl)
        } catch {
          return fail("Catalog media source URL must be a valid HTTPS URL")
        }
      })()
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
        fail("Catalog media source URL must be a credential-free HTTPS URL")
      }
    }
    if (
      (input.source_type === "manufacturer" ||
        input.source_type === "authorized_distributor") !==
      Boolean(sourceUrl)
    ) {
      fail("Catalog media source type does not match its reference kind")
    }
    if (!Number.isSafeInteger(input.sort_order) || input.sort_order < 0) {
      fail("Catalog media sort order must be a non-negative safe integer")
    }
    const actorId = requiredText("Catalog media source actor", input.actor_id, 128)
    const recordedAt = validDate("Catalog media source", input.recorded_at)
    const checklist = validateChecklist(input.packaging_match_checklist)
    const originalDigest = validDigest(
      "Catalog media original digest",
      input.original_digest_sha256,
    )

    const created = await this.unsafeCreateMediaAssets({
      product_id: productId,
      product_variant_id: productVariantId,
      purpose: input.purpose,
      alt_text: altText,
      sort_order: input.sort_order,
      state: "missing",
      revision: 0,
      source_type: input.source_type,
      source_url: sourceUrl,
      store_owned_reference: storeReference,
      permission_basis: permissionBasis,
      original_digest_sha256: originalDigest,
      master_digest_sha256: null,
      master_storage_key: null,
      master_width: null,
      master_height: null,
      packaging_match_checklist: checklist,
      source_recorded_by: actorId,
      source_recorded_at: recordedAt,
      processed_by: null,
      processed_at: null,
      review_submitted_by: null,
      review_submitted_at: null,
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      approved_at: null,
    })

    try {
      return await this.unsafeUpdateMediaAssets({
        id: created.id,
        state: nextMediaState("missing", "source_recorded"),
        revision: 1,
      })
    } catch (error) {
      await this.unsafeDeleteMediaAssets(created.id)
      throw error
    }
  }

  async completeProcessing(input: {
    id: string
    expected_revision: number
    expected_original_digest_sha256: string
    master_digest_sha256: string
    master_storage_key: string
    master_width: number
    master_height: number
    actor_id: string
    processed_at: Date | string
    derivatives: DerivativeRecordInput[]
  }) {
    const asset = await this.retrieveMediaAsset(input.id, {
      relations: ["derivatives"],
    })
    assertExpectedRevision(asset, input.expected_revision)
    if (asset.state !== "source_recorded") {
      fail("Catalog media must have a recorded source before processing")
    }
    validDigest("Expected original digest", input.expected_original_digest_sha256)
    if (asset.original_digest_sha256 !== input.expected_original_digest_sha256) {
      fail("Catalog media source changed before processing", MedusaError.Types.CONFLICT)
    }
    const masterDigest = validDigest(
      "Catalog media master digest",
      input.master_digest_sha256,
    )
    assertSafeMediaStorageKey(input.master_storage_key)
    if (
      input.master_storage_key !==
      `catalog-media/${asset.id}/${masterDigest}/master.webp`
    ) {
      fail("Catalog media master storage key does not match its asset and digest")
    }
    validPositiveInteger("Catalog media master width", input.master_width)
    validPositiveInteger("Catalog media master height", input.master_height)
    if ((asset.derivatives ?? []).length) {
      fail("Catalog media source has already been processed", MedusaError.Types.CONFLICT)
    }
    validateDerivativeSet(asset.id, masterDigest, input.derivatives)
    const actorId = requiredText("Catalog media processing actor", input.actor_id, 128)
    const processedAt = validDate("Catalog media processing", input.processed_at)

    const created = await this.unsafeCreateMediaDerivatives(
      input.derivatives.map((derivative) => ({
        media_asset_id: asset.id,
        ...derivative,
        approved_by: null,
        approved_at: null,
      })),
    )
    try {
      return await this.unsafeUpdateMediaAssets({
        id: asset.id,
        state: nextMediaState("source_recorded", "editing"),
        revision: asset.revision + 1,
        master_digest_sha256: masterDigest,
        master_storage_key: input.master_storage_key,
        master_width: input.master_width,
        master_height: input.master_height,
        processed_by: actorId,
        processed_at: processedAt,
      })
    } catch (error) {
      const ids = (Array.isArray(created) ? created : [created]).map(
        (derivative: any) => derivative.id,
      )
      if (ids.length) await this.unsafeDeleteMediaDerivatives(ids)
      throw error
    }
  }

  async submitForReview(input: {
    id: string
    expected_revision: number
    expected_master_digest_sha256: string
    actor_id: string
    submitted_at: Date | string
  }) {
    const asset = await this.retrieveMediaAsset(input.id, {
      relations: ["derivatives"],
    })
    assertExpectedRevision(asset, input.expected_revision)
    assertExpectedMaster(asset, input.expected_master_digest_sha256)
    if (asset.state !== "editing") fail("Only edited catalog media can enter review")
    const masterDigest = asset.master_digest_sha256!
    validateDerivativeSet(
      asset.id,
      masterDigest,
      asset.derivatives as DerivativeRecordInput[],
    )
    const actorId = requiredText("Catalog media review submitter", input.actor_id, 128)
    const submittedAt = validDate("Catalog media review submission", input.submitted_at)
    return this.unsafeUpdateMediaAssets({
      id: asset.id,
      state: nextMediaState("editing", "review"),
      revision: asset.revision + 1,
      review_submitted_by: actorId,
      review_submitted_at: submittedAt,
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      approved_at: null,
    })
  }

  async rejectReview(input: {
    id: string
    expected_revision: number
    expected_master_digest_sha256: string
    actor_id: string
    reviewed_at: Date | string
    rejection_reason: string
  }) {
    const asset = await this.retrieveMediaAsset(input.id)
    assertExpectedRevision(asset, input.expected_revision)
    assertExpectedMaster(asset, input.expected_master_digest_sha256)
    if (asset.state !== "review") fail("Only catalog media in review can be rejected")
    const actorId = requiredText("Catalog media reviewer", input.actor_id, 128)
    const rejectionReason = requiredText(
      "Catalog media rejection reason",
      input.rejection_reason,
      1_000,
    )
    const reviewedAt = validDate("Catalog media rejection", input.reviewed_at)
    return this.unsafeUpdateMediaAssets({
      id: asset.id,
      state: nextMediaState("review", "editing", {
        rejectionReason,
      }),
      revision: asset.revision + 1,
      reviewed_by: actorId,
      reviewed_at: reviewedAt,
      rejection_reason: rejectionReason,
      approved_at: null,
    })
  }

  async approveReview(input: {
    id: string
    expected_revision: number
    expected_master_digest_sha256: string
    actor_id: string
    approved_at: Date | string
  }) {
    const asset = await this.retrieveMediaAsset(input.id, {
      relations: ["derivatives"],
    })
    assertExpectedRevision(asset, input.expected_revision)
    assertExpectedMaster(asset, input.expected_master_digest_sha256)
    if (asset.state !== "review") fail("Only catalog media in review can be approved")
    const checklist = validateChecklist(
      asset.packaging_match_checklist as PackagingMatchChecklist,
    )
    if (
      !checklist.brand ||
      !checklist.product_name ||
      !checklist.variant_or_size ||
      !checklist.packaging_version
    ) {
      fail("Every packaging match check must pass before approval")
    }
    const masterDigest = asset.master_digest_sha256!
    validateDerivativeSet(
      asset.id,
      masterDigest,
      asset.derivatives as DerivativeRecordInput[],
    )
    const actorId = requiredText("Catalog media reviewer", input.actor_id, 128)
    const approvedAt = validDate("Catalog media approval", input.approved_at)
    const snapshot = assetSnapshot(asset)
    const nextState = nextMediaState("review", "approved", {
      reviewerId: actorId,
      approvedAt: approvedAt.toISOString(),
    })

    const approved = await this.unsafeUpdateMediaAssets({
      id: asset.id,
      state: nextState,
      revision: asset.revision + 1,
      reviewed_by: actorId,
      reviewed_at: approvedAt,
      rejection_reason: null,
      approved_at: approvedAt,
    })
    try {
      await this.unsafeUpdateMediaDerivatives(
        asset.derivatives.map((derivative: any) => ({
          id: derivative.id,
          approved_by: actorId,
          approved_at: approvedAt,
        })),
      )
    } catch (error) {
      await this.restoreMediaState(snapshot)
      throw error
    }
    return approved
  }

  async invalidateApprovalForDigestChange(input: {
    id: string
    expected_revision: number
    original_digest_sha256: string
    master_digest_sha256: string
    master_storage_key: string
    master_width: number
    master_height: number
    actor_id: string
    changed_at: Date | string
  }) {
    const asset = await this.retrieveMediaAsset(input.id, {
      relations: ["derivatives"],
    })
    assertExpectedRevision(asset, input.expected_revision)
    const originalDigest = validDigest(
      "Catalog media original digest",
      input.original_digest_sha256,
    )
    const masterDigest = validDigest(
      "Catalog media master digest",
      input.master_digest_sha256,
    )
    if (
      originalDigest === asset.original_digest_sha256 &&
      masterDigest === asset.master_digest_sha256
    ) {
      fail("Catalog media approval invalidation requires a digest change")
    }
    assertSafeMediaStorageKey(input.master_storage_key)
    if (
      input.master_storage_key !==
      `catalog-media/${asset.id}/${masterDigest}/master.webp`
    ) {
      fail("Catalog media replacement master key does not match its digest")
    }
    validPositiveInteger("Catalog media master width", input.master_width)
    validPositiveInteger("Catalog media master height", input.master_height)
    const actorId = requiredText("Catalog media change actor", input.actor_id, 128)
    const changedAt = validDate("Catalog media digest change", input.changed_at)
    const snapshot = assetSnapshot(asset)

    const invalidated = await this.unsafeUpdateMediaAssets({
      id: asset.id,
      state: "editing",
      revision: asset.revision + 1,
      original_digest_sha256: originalDigest,
      master_digest_sha256: masterDigest,
      master_storage_key: input.master_storage_key,
      master_width: input.master_width,
      master_height: input.master_height,
      processed_by: actorId,
      processed_at: changedAt,
      review_submitted_by: null,
      review_submitted_at: null,
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      approved_at: null,
    })
    try {
      if (asset.derivatives.length) {
        await this.unsafeUpdateMediaDerivatives(
          asset.derivatives.map((derivative: any) => ({
            id: derivative.id,
            approved_by: null,
            approved_at: null,
          })),
        )
      }
    } catch (error) {
      await this.restoreMediaState(snapshot)
      throw error
    }
    return invalidated
  }

  async snapshotMediaState(id: string) {
    return assetSnapshot(
      await this.retrieveMediaAsset(id, { relations: ["derivatives"] }),
    )
  }

  async restoreMediaState(snapshot: MediaAssetSnapshot) {
    await this.unsafeUpdateMediaAssets({
      id: snapshot.id,
      state: snapshot.state,
      revision: snapshot.revision,
      reviewed_by: snapshot.reviewed_by,
      reviewed_at: snapshot.reviewed_at,
      rejection_reason: snapshot.rejection_reason,
      approved_at: snapshot.approved_at,
      review_submitted_by: snapshot.review_submitted_by,
      review_submitted_at: snapshot.review_submitted_at,
      original_digest_sha256: snapshot.original_digest_sha256,
      master_digest_sha256: snapshot.master_digest_sha256,
      master_storage_key: snapshot.master_storage_key,
      master_width: snapshot.master_width,
      master_height: snapshot.master_height,
      processed_by: snapshot.processed_by,
      processed_at: snapshot.processed_at,
    })
    if (snapshot.derivatives.length) {
      await this.unsafeUpdateMediaDerivatives(snapshot.derivatives)
    }
  }

  async removeAssetForCompensation(input: {
    id: string
    original_digest_sha256: string
  }) {
    const asset = await this.retrieveMediaAsset(input.id)
    if (asset.original_digest_sha256 !== input.original_digest_sha256) {
      fail("Catalog media compensation digest does not match", MedusaError.Types.NOT_ALLOWED)
    }
    return this.unsafeDeleteMediaAssets(input.id)
  }

  // The development delivery route serves a file only when this returns it: an
  // approved derivative of an approved asset, tied to the asset's current master.
  async findApprovedPublicDerivative(storageKey: string): Promise<{
    mimeType: "image/avif" | "image/webp"
    byteSize: number
    digestSha256: string
  } | null> {
    assertSafeMediaStorageKey(storageKey)
    const [derivative] = (await this.listMediaDerivatives(
      { storage_key: storageKey },
      { relations: ["media_asset"], take: 1 },
    )) as any[]
    const asset = derivative?.media_asset
    if (
      !derivative ||
      !asset ||
      asset.state !== "approved" ||
      !derivative.approved_at ||
      !derivative.approved_by ||
      !asset.master_digest_sha256 ||
      derivative.master_digest_sha256 !== asset.master_digest_sha256
    ) {
      return null
    }
    return {
      mimeType: derivative.mime_type,
      byteSize: Number(derivative.byte_size),
      digestSha256: derivative.digest_sha256,
    }
  }

  async listApprovedPublicImages(input: {
    product_id: string
    public_base_url: string
  }): Promise<
    Array<{
      assetId: string
      purpose: MediaPurpose
      sortOrder: number
      image: CatalogImageDto
    }>
  > {
    const baseUrl = (() => {
      try {
        return new URL(input.public_base_url)
      } catch {
        return fail("Catalog media public base URL is invalid")
      }
    })()
    if (!baseUrl.pathname.endsWith("/")) baseUrl.pathname += "/"
    if (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") {
      fail("Catalog media public base URL must use HTTP or HTTPS")
    }
    const assets = await this.listMediaAssets(
      { product_id: input.product_id, state: "approved" },
      { relations: ["derivatives"], order: { sort_order: "ASC" } },
    )

    return assets.flatMap((asset: any) => {
      const current = (asset.derivatives ?? []).filter(
        (derivative: any) =>
          derivative.approved_at &&
          derivative.approved_by &&
          derivative.master_digest_sha256 === asset.master_digest_sha256,
      )
      const formatsByWidth = new Map<number, any[]>()
      for (const derivative of current) {
        const values = formatsByWidth.get(derivative.width) ?? []
        values.push(derivative)
        formatsByWidth.set(derivative.width, values)
      }
      const completeWidths = [...formatsByWidth.entries()]
        .filter(([, values]) =>
          ["avif", "webp"].every((format) =>
            values.some((value) => value.format === format),
          ),
        )
        .sort(([left], [right]) => left - right)
      if (!completeWidths.length) return []
      const [, largest] = completeWidths.at(-1)!
      const largestWebp = largest.find((item) => item.format === "webp")
      const sources = completeWidths.flatMap(([, values]) =>
        ["avif", "webp"].map((format) => {
          const derivative = values.find((item) => item.format === format)
          const encodedKey = derivative.storage_key
            .split("/")
            .map((segment: string) => encodeURIComponent(segment))
            .join("/")
          return {
            src: new URL(encodedKey, baseUrl).toString(),
            type: derivative.mime_type,
            width: derivative.width,
          }
        }),
      )
      return [
        {
          assetId: asset.id,
          purpose: asset.purpose,
          sortOrder: asset.sort_order,
          image: {
            alt: asset.alt_text,
            width: largestWebp.width,
            height: largestWebp.height,
            sources,
          },
        },
      ]
    })
  }
}

export type { MediaAssetSnapshot }
export default CatalogMediaModuleService
