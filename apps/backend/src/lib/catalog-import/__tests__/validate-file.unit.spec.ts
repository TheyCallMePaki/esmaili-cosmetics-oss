import { createHash } from "node:crypto"
import {
  CatalogImportValidationError,
  MAX_IMPORT_BYTES,
  inspectCatalogImportBytes,
  validateCatalogImportFile,
} from "../validate-file"

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)

const captureError = (run: () => unknown): CatalogImportValidationError => {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(CatalogImportValidationError)
    return error as CatalogImportValidationError
  }
  throw new Error("Expected catalog import validation to fail")
}

describe("catalog import byte validation", () => {
  it("accepts one UTF-8 BOM, retains the raw-byte digest, and strips the BOM from text", () => {
    const input = bytes("\uFEFFsku,title\r\nA-1,کرم\r\n")
    const inspected = validateCatalogImportFile({
      bytes: input,
      fileName: "catalog.CSV",
      mediaType: "text/csv; charset=utf-8",
    })

    expect(inspected).toMatchObject({
      byteCount: input.byteLength,
      text: "sku,title\r\nA-1,کرم\r\n",
    })
    expect(inspected.digestSha256).toBe(
      createHash("sha256").update(input).digest("hex"),
    )
    expect(inspectCatalogImportBytes(input).digestSha256).toBe(
      inspected.digestSha256,
    )
  })

  it.each([
    {
      label: "a spoofed extension",
      fileName: "catalog.xlsx",
      mediaType: "text/csv",
      code: "FILE_EXTENSION_INVALID",
    },
    {
      label: "a spoofed media type",
      fileName: "catalog.csv",
      mediaType: "application/vnd.ms-excel",
      code: "MEDIA_TYPE_INVALID",
    },
  ])("rejects $label", ({ fileName, mediaType, code }) => {
    expect(
      captureError(() =>
        validateCatalogImportFile({
          bytes: bytes("sku,title\nA-1,Cream\n"),
          fileName,
          mediaType,
        }),
      ),
    ).toMatchObject({ code })
  })

  it("rejects oversized, empty, invalid UTF-8, NUL, and control-bearing data", () => {
    expect(
      captureError(() => inspectCatalogImportBytes(new Uint8Array(MAX_IMPORT_BYTES + 1))),
    ).toMatchObject({ code: "FILE_TOO_LARGE" })
    expect(captureError(() => inspectCatalogImportBytes(new Uint8Array()))).toMatchObject({
      code: "FILE_EMPTY",
    })
    expect(
      captureError(() => inspectCatalogImportBytes(Uint8Array.from([0xff]))),
    ).toMatchObject({ code: "UTF8_INVALID" })
    expect(captureError(() => inspectCatalogImportBytes(bytes("a\0b")))).toMatchObject({
      code: "CONTROL_CHARACTER",
    })
    expect(captureError(() => inspectCatalogImportBytes(bytes("a\u0007b")))).toMatchObject({
      code: "CONTROL_CHARACTER",
    })
  })
})
