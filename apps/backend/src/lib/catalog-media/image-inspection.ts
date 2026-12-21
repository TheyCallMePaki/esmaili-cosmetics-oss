import { createHash } from "node:crypto"
import { MedusaError } from "@medusajs/framework/utils"
import sharp from "sharp"

export const MAX_MEDIA_UPLOAD_BYTES = 12 * 1024 * 1024
export const MAX_MEDIA_INPUT_PIXELS = 25_000_000
export const APPROVED_MEDIA_WIDTHS = [320, 640, 960, 1280] as const

export type AllowedMediaInputFormat = "jpeg" | "png" | "webp"
export type MediaDerivativeFormat = "avif" | "webp"

export type CleanedMediaImage = Readonly<{
  inputFormat: AllowedMediaInputFormat
  originalDigestSha256: string
  masterDigestSha256: string
  masterMimeType: "image/webp"
  width: number
  height: number
  masterBytes: Buffer
}>

export type GeneratedMediaDerivative = Readonly<{
  format: MediaDerivativeFormat
  mimeType: "image/avif" | "image/webp"
  width: number
  height: number
  byteSize: number
  digestSha256: string
  bytes: Buffer
}>

type InspectionLimits = Readonly<{
  maxInputBytes?: number
  maxInputPixels?: number
}>

const sha256 = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex")

const invalidMedia = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message)

const sharpOptions = (maxInputPixels: number) => ({
  failOn: "error" as const,
  limitInputPixels: maxInputPixels,
  limitInputChannels: 4,
  sequentialRead: true,
  pages: 1,
})

const translateSharpError = (error: unknown): never => {
  const message = error instanceof Error ? error.message : String(error)
  if (/pixel|limitInputPixels|image dimensions exceed/i.test(message)) {
    throw invalidMedia("Catalog media exceeds the configured pixel limit")
  }
  throw invalidMedia(
    `Catalog media bytes could not be safely decoded: ${message}`,
  )
}

export const inspectAndCleanImage = async (
  bytes: Buffer,
  limits: InspectionLimits = {},
): Promise<CleanedMediaImage> => {
  const maxInputBytes = limits.maxInputBytes ?? MAX_MEDIA_UPLOAD_BYTES
  const maxInputPixels = limits.maxInputPixels ?? MAX_MEDIA_INPUT_PIXELS
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw invalidMedia("Catalog media requires non-empty image bytes")
  }
  if (bytes.length > maxInputBytes) {
    throw invalidMedia("Catalog media exceeds the configured byte limit")
  }
  if (!Number.isSafeInteger(maxInputPixels) || maxInputPixels <= 0) {
    throw invalidMedia(
      "Catalog media pixel limit must be a positive safe integer",
    )
  }

  const metadata: sharp.Metadata = await sharp(
    bytes,
    sharpOptions(maxInputPixels),
  )
    .metadata()
    .catch(translateSharpError)

  if (!(["jpeg", "png", "webp"] as const).includes(metadata.format as any)) {
    throw invalidMedia("Catalog media must contain JPEG, PNG, or WebP bytes")
  }
  if (!metadata.width || !metadata.height) {
    throw invalidMedia("Catalog media dimensions could not be inspected")
  }
  if (metadata.width * metadata.height > maxInputPixels) {
    throw invalidMedia("Catalog media exceeds the configured pixel limit")
  }
  if ((metadata.pages ?? 1) !== 1) {
    throw invalidMedia("Catalog media must be a single-frame image")
  }

  const output = await sharp(bytes, {
      ...sharpOptions(maxInputPixels),
      autoOrient: true,
    })
      .toColorspace("srgb")
      .webp({ lossless: true, effort: 6 })
      .toBuffer({ resolveWithObject: true })
      .catch(translateSharpError)

  const masterBytes = Buffer.from(output.data)
  return {
    inputFormat: metadata.format as AllowedMediaInputFormat,
    originalDigestSha256: sha256(bytes),
    masterDigestSha256: sha256(masterBytes),
    masterMimeType: "image/webp",
    width: output.info.width,
    height: output.info.height,
    masterBytes,
  }
}

export const createMediaDerivatives = async (
  masterBytes: Buffer,
  widths: readonly number[] = APPROVED_MEDIA_WIDTHS,
): Promise<GeneratedMediaDerivative[]> => {
  const metadata = await sharp(
    masterBytes,
    sharpOptions(MAX_MEDIA_INPUT_PIXELS),
  ).metadata()
  if (metadata.format !== "webp" || !metadata.width || !metadata.height) {
    throw invalidMedia(
      "Catalog media derivatives require a cleaned WebP master",
    )
  }
  const requestedWidths = widths.filter(
    (width, index) =>
      Number.isSafeInteger(width) &&
      width > 0 &&
      width <= metadata.width! &&
      widths.indexOf(width) === index,
  )
  if (!requestedWidths.length) {
    throw invalidMedia(
      "Catalog media is too small for an approved derivative width",
    )
  }

  const derivatives: GeneratedMediaDerivative[] = []
  for (const width of requestedWidths) {
    for (const format of ["avif", "webp"] as const) {
      let pipeline = sharp(
        masterBytes,
        sharpOptions(MAX_MEDIA_INPUT_PIXELS),
      )
        .resize({
          width,
          withoutEnlargement: true,
          fastShrinkOnLoad: false,
        })
        .toColorspace("srgb")
      pipeline =
        format === "avif"
          ? pipeline.avif({ quality: 70, effort: 4, chromaSubsampling: "4:4:4" })
          : pipeline.webp({ quality: 82, effort: 6, smartSubsample: true })
      const output = await pipeline.toBuffer({ resolveWithObject: true })
      const bytes = Buffer.from(output.data)
      if (output.info.width !== width) {
        throw invalidMedia(
          "Catalog media derivative width is not deterministic",
        )
      }
      derivatives.push({
        format,
        mimeType: format === "avif" ? "image/avif" : "image/webp",
        width: output.info.width,
        height: output.info.height,
        byteSize: bytes.length,
        digestSha256: sha256(bytes),
        bytes,
      })
    }
  }
  return derivatives
}
