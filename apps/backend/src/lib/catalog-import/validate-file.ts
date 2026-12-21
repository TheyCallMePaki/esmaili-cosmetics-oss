import { createHash } from "node:crypto"

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024
export const ALLOWED_IMPORT_MEDIA_TYPES = ["text/csv"] as const

export type CatalogImportValidationCode =
  | "FILE_EMPTY"
  | "FILE_TOO_LARGE"
  | "FILE_EXTENSION_INVALID"
  | "MEDIA_TYPE_INVALID"
  | "UTF8_INVALID"
  | "CONTROL_CHARACTER"
  | "MULTIPLE_BOM"
  | "CSV_HEADERS_INVALID"

export class CatalogImportValidationError extends Error {
  readonly code: CatalogImportValidationCode

  constructor(code: CatalogImportValidationCode, message: string) {
    super(message)
    this.name = "CatalogImportValidationError"
    this.code = code
  }
}

export type CatalogImportByteInspection = Readonly<{
  digestSha256: string
  byteCount: number
  text: string
}>

export type ValidateCatalogImportFileInput = Readonly<{
  bytes: Uint8Array
  fileName: string
  mediaType: string
}>

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u

export const normalizeCatalogImportFileName = (fileName: string): string =>
  fileName
    .normalize("NFKC")
    .replaceAll("\\", "/")
    .split("/")
    .at(-1)!
    .trim()
    .slice(0, 255)

export const validateCatalogImportMetadata = (
  fileName: string,
  mediaType: string,
): void => {
  const normalizedFileName = normalizeCatalogImportFileName(fileName)
  if (!normalizedFileName.toLocaleLowerCase("en-US").endsWith(".csv")) {
    throw new CatalogImportValidationError(
      "FILE_EXTENSION_INVALID",
      "Catalog import filename must use the .csv extension",
    )
  }

  const normalizedMediaType = mediaType
    .split(";", 1)[0]
    .trim()
    .toLocaleLowerCase("en-US")
  if (!(ALLOWED_IMPORT_MEDIA_TYPES as readonly string[]).includes(normalizedMediaType)) {
    throw new CatalogImportValidationError(
      "MEDIA_TYPE_INVALID",
      "Catalog import media type must be text/csv",
    )
  }
}

export const inspectCatalogImportBytes = (
  bytes: Uint8Array,
): CatalogImportByteInspection => {
  if (bytes.byteLength === 0) {
    throw new CatalogImportValidationError("FILE_EMPTY", "Catalog import file is empty")
  }
  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new CatalogImportValidationError(
      "FILE_TOO_LARGE",
      `Catalog import file cannot exceed ${MAX_IMPORT_BYTES} bytes`,
    )
  }

  let decoded: string
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    throw new CatalogImportValidationError(
      "UTF8_INVALID",
      "Catalog import file must contain valid UTF-8",
    )
  }

  if (decoded.startsWith("\uFEFF")) {
    decoded = decoded.slice(1)
    if (decoded.startsWith("\uFEFF")) {
      throw new CatalogImportValidationError(
        "MULTIPLE_BOM",
        "Catalog import file may contain only one leading UTF-8 BOM",
      )
    }
  }
  if (CONTROL_CHARACTERS.test(decoded)) {
    throw new CatalogImportValidationError(
      "CONTROL_CHARACTER",
      "Catalog import file contains a prohibited control character",
    )
  }

  return {
    digestSha256: createHash("sha256").update(bytes).digest("hex"),
    byteCount: bytes.byteLength,
    text: decoded,
  }
}

export const validateCatalogImportFile = (
  input: ValidateCatalogImportFileInput,
): CatalogImportByteInspection => {
  validateCatalogImportMetadata(input.fileName, input.mediaType)
  return inspectCatalogImportBytes(input.bytes)
}
