import { asToman, normalizeSku } from "@esmaili/catalog-domain"
import type {
  CatalogImportAdapter,
  CatalogImportMappedRow,
  CatalogImportRejection,
} from "./adapter"
import { parseCsv } from "./parse-csv"
import {
  CatalogImportValidationError,
  inspectCatalogImportBytes,
} from "./validate-file"

export const SYNTHETIC_ADAPTER_ID = "synthetic-v1"
export const SYNTHETIC_HEADERS = [
  "sku",
  "title",
  "imported_value_toman",
  "stock",
] as const

const parseNonNegativeSafeInteger = (value: string): number | null => {
  if (!/^(?:0|[1-9]\d*)$/u.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

export const syntheticCatalogImportAdapter: CatalogImportAdapter = {
  id: SYNTHETIC_ADAPTER_ID,

  inspect(bytes) {
    const inspected = inspectCatalogImportBytes(bytes)
    const parsed = parseCsv(inspected.text)
    const exactHeaders =
      parsed.headers.length === SYNTHETIC_HEADERS.length &&
      parsed.headers.every((header, index) => header === SYNTHETIC_HEADERS[index])

    if (!exactHeaders) {
      throw new CatalogImportValidationError(
        "CSV_HEADERS_INVALID",
        `synthetic-v1 requires exact headers: ${SYNTHETIC_HEADERS.join(",")}`,
      )
    }

    return {
      adapterId: SYNTHETIC_ADAPTER_ID,
      digestSha256: inspected.digestSha256,
      byteCount: inspected.byteCount,
      rowCount: parsed.records.length,
      headers: parsed.headers,
      records: parsed.records,
    }
  },

  mapRow(record, rowNumber): CatalogImportMappedRow {
    const original = Object.fromEntries(
      SYNTHETIC_HEADERS.map((header) => [header, record[header] ?? ""]),
    )
    const rejections: CatalogImportRejection[] = []

    let stableSku: string | null = null
    try {
      stableSku = normalizeSku(original.sku)
    } catch {
      rejections.push({
        field: "sku",
        code: "SKU_INVALID",
        explanation: "SKU must be a supported stable identifier",
      })
    }

    const title = original.title.normalize("NFKC").trim()
    if (!title) {
      rejections.push({
        field: "title",
        code: "TITLE_REQUIRED",
        explanation: "Title is required",
      })
    }

    const importedValue = parseNonNegativeSafeInteger(
      original.imported_value_toman,
    )
    if (importedValue === null) {
      rejections.push({
        field: "imported_value_toman",
        code: "IMPORTED_VALUE_TOMAN_INVALID",
        explanation: "Imported value must be a non-negative safe integer Toman",
      })
    }

    const stock = parseNonNegativeSafeInteger(original.stock)
    if (stock === null) {
      rejections.push({
        field: "stock",
        code: "STOCK_INVALID",
        explanation: "Stock must be a non-negative safe integer",
      })
    }

    if (
      rejections.length ||
      stableSku === null ||
      importedValue === null ||
      stock === null
    ) {
      return {
        accepted: false,
        rowNumber,
        stableSku,
        rejections,
        original,
      }
    }

    return {
      accepted: true,
      rowNumber,
      row: {
        stableSku,
        title,
        importedValueToman: asToman(importedValue),
        stock,
      },
      original,
    }
  },
}
