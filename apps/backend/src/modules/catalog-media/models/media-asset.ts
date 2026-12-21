import type { MediaState } from "@esmaili/catalog-domain"
import { model } from "@medusajs/framework/utils"
import { MediaDerivative } from "./media-derivative"

export type MediaPurpose = "primary" | "gallery" | "texture" | "scale"
export type MediaSourceType =
  | "manufacturer"
  | "authorized_distributor"
  | "packaging"
  | "store_owned"

export type PackagingMatchChecklist = {
  brand: boolean
  product_name: boolean
  variant_or_size: boolean
  packaging_version: boolean
  notes?: string
}

export const MediaAsset = model
  .define("media_asset", {
    id: model.id({ prefix: "media" }).primaryKey(),
    product_id: model.text(),
    product_variant_id: model.text().nullable(),
    purpose: model.enum(["primary", "gallery", "texture", "scale"]),
    alt_text: model.text(),
    sort_order: model.number().default(0),
    state: model
      .enum(["missing", "source_recorded", "editing", "review", "approved"])
      .default("missing"),
    revision: model.number().default(0),
    source_type: model.enum([
      "manufacturer",
      "authorized_distributor",
      "packaging",
      "store_owned",
    ]),
    source_url: model.text().nullable(),
    store_owned_reference: model.text().nullable(),
    permission_basis: model.text(),
    original_digest_sha256: model.text(),
    master_digest_sha256: model.text().nullable(),
    master_storage_key: model.text().nullable(),
    master_width: model.number().nullable(),
    master_height: model.number().nullable(),
    packaging_match_checklist: model.json<PackagingMatchChecklist>(),
    source_recorded_by: model.text(),
    source_recorded_at: model.dateTime(),
    processed_by: model.text().nullable(),
    processed_at: model.dateTime().nullable(),
    review_submitted_by: model.text().nullable(),
    review_submitted_at: model.dateTime().nullable(),
    reviewed_by: model.text().nullable(),
    reviewed_at: model.dateTime().nullable(),
    rejection_reason: model.text().nullable(),
    approved_at: model.dateTime().nullable(),
    derivatives: model.hasMany(() => MediaDerivative, {
      mappedBy: "media_asset",
    }),
  })
  .cascades({ delete: ["derivatives"] })
  .checks([
    { name: "media_asset_revision_non_negative", expression: "revision >= 0" },
    {
      name: "media_asset_sort_order_non_negative",
      expression: "sort_order >= 0",
    },
    {
      name: "media_asset_master_width_positive",
      expression: "master_width IS NULL OR master_width > 0",
    },
    {
      name: "media_asset_master_height_positive",
      expression: "master_height IS NULL OR master_height > 0",
    },
  ])
  .indexes([
    {
      name: "IDX_media_asset_product_state",
      on: ["product_id", "state"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_media_asset_variant",
      on: ["product_variant_id"],
      where: "deleted_at IS NULL AND product_variant_id IS NOT NULL",
    },
    {
      name: "IDX_media_asset_original_digest",
      on: ["original_digest_sha256"],
      where: "deleted_at IS NULL",
    },
  ])

export type MediaAssetState = MediaState

export default MediaAsset
