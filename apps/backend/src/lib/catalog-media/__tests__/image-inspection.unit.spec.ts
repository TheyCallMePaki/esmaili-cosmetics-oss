import sharp from "sharp"
import {
  APPROVED_MEDIA_WIDTHS,
  createMediaDerivatives,
  inspectAndCleanImage,
} from "../image-inspection"
import { createSafeRasterFixture, onePixelGifFixture } from "./fixtures"

describe("catalog media byte inspection and deterministic derivatives", () => {
  it.each(["jpeg", "png", "webp"] as const)(
    "accepts inspected %s bytes without relying on a filename or client media type",
    async (format) => {
      const bytes = await createSafeRasterFixture({ format })
      const result = await inspectAndCleanImage(bytes)

      expect(result.inputFormat).toBe(format)
      expect(result.originalDigestSha256).toMatch(/^[a-f0-9]{64}$/u)
      expect(result.masterDigestSha256).toMatch(/^[a-f0-9]{64}$/u)
      expect(result.masterMimeType).toBe("image/webp")
      expect(result.width).toBe(800)
      expect(result.height).toBe(600)
      expect(result.masterBytes.length).toBeGreaterThan(0)
    },
  )

  it("rejects decoded formats outside JPEG, PNG, and WebP", async () => {
    await expect(inspectAndCleanImage(onePixelGifFixture)).rejects.toThrow(
      /jpeg, png, or webp/i,
    )
  })

  it("rejects images over the configured pixel limit before processing", async () => {
    const bytes = await createSafeRasterFixture({
      format: "png",
      width: 101,
      height: 101,
    })

    await expect(
      inspectAndCleanImage(bytes, { maxInputPixels: 10_000 }),
    ).rejects.toThrow(/pixel limit/i)
  })

  it("auto-orients and strips EXIF, XMP, IPTC, and orientation metadata", async () => {
    const bytes = await createSafeRasterFixture({
      format: "jpeg",
      width: 640,
      height: 480,
      orientation: 6,
      includeExif: true,
    })

    const result = await inspectAndCleanImage(bytes)
    const metadata = await sharp(result.masterBytes).metadata()

    expect({ width: result.width, height: result.height }).toEqual({
      width: 480,
      height: 640,
    })
    expect(metadata.orientation).toBeUndefined()
    expect(metadata.exif).toBeUndefined()
    expect(metadata.xmp).toBeUndefined()
    expect(metadata.iptc).toBeUndefined()
  })

  it("creates repeatable AVIF and WebP derivatives at approved dimensions", async () => {
    const source = await createSafeRasterFixture({
      format: "png",
      width: 800,
      height: 600,
    })
    const cleaned = await inspectAndCleanImage(source)

    const first = await createMediaDerivatives(cleaned.masterBytes)
    const second = await createMediaDerivatives(cleaned.masterBytes)

    expect(APPROVED_MEDIA_WIDTHS).toEqual([320, 640, 960, 1280])
    expect(
      first.map(({ format, width, height, mimeType }) => ({
        format,
        width,
        height,
        mimeType,
      })),
    ).toEqual([
      { format: "avif", width: 320, height: 240, mimeType: "image/avif" },
      { format: "webp", width: 320, height: 240, mimeType: "image/webp" },
      { format: "avif", width: 640, height: 480, mimeType: "image/avif" },
      { format: "webp", width: 640, height: 480, mimeType: "image/webp" },
    ])
    expect(first.map((item) => item.digestSha256)).toEqual(
      second.map((item) => item.digestSha256),
    )
    expect(first.every((item) => item.bytes.length === item.byteSize)).toBe(true)
  })
})

jest.setTimeout(30_000)
