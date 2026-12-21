import { model } from "@medusajs/framework/utils"
import { MediaAsset } from "./media-asset"

export const MediaDerivative = model
  .define("media_derivative", {
    id: model.id({ prefix: "mder" }).primaryKey(),
    media_asset: model.belongsTo(() => MediaAsset, {
      mappedBy: "derivatives",
    }),
    format: model.enum(["avif", "webp"]),
    width: model.number(),
    height: model.number(),
    mime_type: model.enum(["image/avif", "image/webp"]),
    byte_size: model.number(),
    digest_sha256: model.text(),
    storage_key: model.text(),
    master_digest_sha256: model.text(),
    approved_by: model.text().nullable(),
    approved_at: model.dateTime().nullable(),
  })
  .checks([
    { name: "media_derivative_width_positive", expression: "width > 0" },
    { name: "media_derivative_height_positive", expression: "height > 0" },
    { name: "media_derivative_byte_size_positive", expression: "byte_size > 0" },
  ])
  .indexes([
    {
      name: "IDX_media_derivative_asset_format_width_unique",
      on: ["media_asset_id", "format", "width"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_media_derivative_storage_key_unique",
      on: ["storage_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default MediaDerivative
