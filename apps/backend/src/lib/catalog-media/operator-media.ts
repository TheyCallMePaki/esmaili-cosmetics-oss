// The operator view of one media asset. It carries what a reviewer needs
// (state, revision, master digest, source and permission facts, checklist,
// current derivatives) and never a storage key, so no private original or
// master location reaches the admin browser.

type MediaDerivativeRecord = {
  id: string
  format: string
  width: number
  height: number
  byte_size: number | string
  master_digest_sha256: string
}

type MediaAssetRecord = {
  id: string
  product_id: string
  product_variant_id: string | null
  purpose: string
  alt_text: string
  sort_order: number
  state: string
  revision: number
  source_type: string
  source_url: string | null
  store_owned_reference: string | null
  permission_basis: string
  master_digest_sha256: string | null
  master_width: number | null
  master_height: number | null
  packaging_match_checklist: {
    brand: boolean
    product_name: boolean
    variant_or_size: boolean
    packaging_version: boolean
    notes?: string | null
  }
  source_recorded_at: Date | string
  processed_at: Date | string | null
  review_submitted_at: Date | string | null
  reviewed_at: Date | string | null
  rejection_reason: string | null
  approved_at: Date | string | null
  created_at: Date | string
  derivatives?: MediaDerivativeRecord[] | null
}

const iso = (value: Date | string | null | undefined) =>
  value == null ? null : new Date(value).toISOString()

export const toOperatorMedia = (
  asset: MediaAssetRecord,
  product: { id: string; title: string } | null,
) => ({
  id: asset.id,
  product: product ? { id: product.id, title: product.title } : null,
  product_id: asset.product_id,
  product_variant_id: asset.product_variant_id,
  purpose: asset.purpose,
  alt_text: asset.alt_text,
  sort_order: asset.sort_order,
  state: asset.state,
  revision: asset.revision,
  master_digest_sha256: asset.master_digest_sha256,
  master_width: asset.master_width,
  master_height: asset.master_height,
  source_type: asset.source_type,
  source_url: asset.source_url,
  store_owned_reference: asset.store_owned_reference,
  permission_basis: asset.permission_basis,
  packaging_match_checklist: {
    brand: asset.packaging_match_checklist.brand,
    product_name: asset.packaging_match_checklist.product_name,
    variant_or_size: asset.packaging_match_checklist.variant_or_size,
    packaging_version: asset.packaging_match_checklist.packaging_version,
    notes: asset.packaging_match_checklist.notes ?? null,
  },
  source_recorded_at: iso(asset.source_recorded_at),
  processed_at: iso(asset.processed_at),
  review_submitted_at: iso(asset.review_submitted_at),
  reviewed_at: iso(asset.reviewed_at),
  rejection_reason: asset.rejection_reason,
  approved_at: iso(asset.approved_at),
  created_at: iso(asset.created_at),
  derivatives: (asset.derivatives ?? [])
    .filter(
      (derivative) =>
        asset.master_digest_sha256 != null &&
        derivative.master_digest_sha256 === asset.master_digest_sha256,
    )
    .sort(
      (left, right) =>
        left.width - right.width || left.format.localeCompare(right.format),
    )
    .map((derivative) => ({
      id: derivative.id,
      format: derivative.format,
      width: derivative.width,
      height: derivative.height,
      byte_size: Number(derivative.byte_size),
    })),
})

export type OperatorMedia = ReturnType<typeof toOperatorMedia>
