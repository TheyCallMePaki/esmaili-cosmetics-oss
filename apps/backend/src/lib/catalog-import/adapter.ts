import type { CatalogImportDifference } from "@esmaili/catalog-domain"
import type { CsvRecord } from "./parse-csv"

export type CatalogImportSourceRecord = Readonly<{
  stableSku: string
  title: string
  importedValueToman: number
  stock: number
}>

export type CatalogImportRejection = Readonly<{
  field: "sku" | "title" | "imported_value_toman" | "stock"
  code:
    | "SKU_INVALID"
    | "TITLE_REQUIRED"
    | "IMPORTED_VALUE_TOMAN_INVALID"
    | "STOCK_INVALID"
    | "DUPLICATE_SKU"
  explanation: string
}>

export type CatalogImportMappedRow =
  | Readonly<{
      accepted: true
      rowNumber: number
      row: CatalogImportSourceRecord
      original: Readonly<Record<string, string>>
    }>
  | Readonly<{
      accepted: false
      rowNumber: number
      stableSku: string | null
      rejections: readonly CatalogImportRejection[]
      original: Readonly<Record<string, string>>
    }>

export type CatalogImportInspection = Readonly<{
  adapterId: string
  digestSha256: string
  byteCount: number
  rowCount: number
  headers: readonly string[]
  records: readonly CsvRecord[]
}>

export interface CatalogImportAdapter {
  readonly id: string
  inspect(bytes: Uint8Array): CatalogImportInspection
  mapRow(record: Readonly<Record<string, string>>, rowNumber: number): CatalogImportMappedRow
}

export type CatalogImportPreviewRowSnapshot = Readonly<{
  rowNumber: number
  sku: string | null
  state: "new" | "changed" | "unchanged" | "warning" | "rejected"
  differences: readonly CatalogImportDifference[]
  rejections: readonly CatalogImportRejection[]
  original: Readonly<Record<string, string>>
  source: CatalogImportSourceRecord | null
}>
