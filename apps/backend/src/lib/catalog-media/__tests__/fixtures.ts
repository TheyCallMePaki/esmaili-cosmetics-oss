import sharp from "sharp"

export type SafeRasterFormat = "jpeg" | "png" | "webp"

export const createSafeRasterFixture = async (input: {
  format: SafeRasterFormat
  width?: number
  height?: number
  orientation?: number
  includeExif?: boolean
}) => {
  const width = input.width ?? 800
  const height = input.height ?? 600
  let pipeline = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 24, g: 112, b: 126, alpha: 0.8 },
    },
  })

  if (input.orientation || input.includeExif) {
    pipeline = pipeline.withMetadata({
      orientation: input.orientation,
      exif: input.includeExif
        ? { IFD0: { Artist: "Safe generated Task 6 fixture" } }
        : undefined,
    })
  }

  if (input.format === "jpeg") return pipeline.jpeg({ quality: 90 }).toBuffer()
  if (input.format === "png") return pipeline.png().toBuffer()
  return pipeline.webp({ quality: 90 }).toBuffer()
}

export const onePixelGifFixture = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
  "base64",
)
