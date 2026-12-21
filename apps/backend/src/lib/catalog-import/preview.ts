/* eslint-disable @medusajs/use-medusa-error-not-generic-error -- Pure import orchestration must not depend on Medusa. */
import {
  asToman,
  normalizeSku,
  type CatalogImportDifference,
  type ImportPreviewState,
} from "@esmaili/catalog-domain"
import type {
  CatalogImportAdapter,
  CatalogImportPreviewRowSnapshot,
  CatalogImportRejection,
  CatalogImportSourceRecord,
} from "./adapter"
import {
  normalizeCatalogImportFileName,
  validateCatalogImportMetadata,
} from "./validate-file"

export type CurrentCatalogRecord = CatalogImportSourceRecord

export interface CurrentCatalogReader {
  listCurrentCatalog(): Promise<readonly CurrentCatalogRecord[]>
}

export type CatalogImportSummaryWarning = Readonly<{
  code: "MISSING_CURRENT_SKU"
  sku: string
  explanation: string
}>

export type CatalogImportPreviewRow = CatalogImportPreviewRowSnapshot &
  Readonly<{
    rejectionCodes: readonly CatalogImportRejection["code"][]
  }>

export type CatalogImportPreviewSummary = Readonly<{
  totalRows: number
  newCount: number
  changedCount: number
  unchangedCount: number
  warningCount: number
  rejectedCount: number
  warnings: readonly CatalogImportSummaryWarning[]
}>

export type PersistCatalogImportPreviewInput = Readonly<{
  adapterId: string
  previewVersion: number
  digestSha256: string
  byteCount: number
  sourceFileName: string
  sourceMediaType: string
  createdBy: string
  summary: CatalogImportPreviewSummary
  rows: readonly CatalogImportPreviewRow[]
}>

export interface CatalogImportPreviewPersistence {
  createPreviewSnapshot(
    input: PersistCatalogImportPreviewInput,
  ): Promise<Readonly<{ id: string }>>
}

export type CreateCatalogImportPreviewInput = Readonly<{
  adapter: CatalogImportAdapter
  bytes: Uint8Array
  fileName: string
  mediaType: string
  createdBy: string
  currentCatalogReader: CurrentCatalogReader
  persistence: CatalogImportPreviewPersistence
}>

export type CatalogImportPreview = Readonly<{
  runId: string
  adapterId: string
  previewVersion: number
  digestSha256: string
  byteCount: number
  sourceFileName: string
  sourceMediaType: string
  rows: readonly CatalogImportPreviewRow[]
  summary: CatalogImportPreviewSummary
}>

const normalizeCurrentCatalog = (
  records: readonly CurrentCatalogRecord[],
): Map<string, CatalogImportSourceRecord> => {
  const normalized = new Map<string, CatalogImportSourceRecord>()

  for (const record of records) {
    const stableSku = normalizeSku(record.stableSku)
    if (normalized.has(stableSku)) {
      throw new Error(`Current catalog contains duplicate stable SKU ${stableSku}`)
    }
    if (!Number.isSafeInteger(record.stock) || record.stock < 0) {
      throw new RangeError(`Current stock for ${stableSku} must be a non-negative safe integer`)
    }

    normalized.set(stableSku, {
      stableSku,
      title: record.title.normalize("NFKC").trim(),
      importedValueToman: asToman(record.importedValueToman),
      stock: record.stock,
    })
  }

  return normalized
}

const differencesFor = (
  source: CatalogImportSourceRecord,
  current: CatalogImportSourceRecord | undefined,
): CatalogImportDifference[] => {
  if (!current) {
    return [
      { field: "title", before: null, after: source.title },
      {
        field: "imported_value_toman",
        before: null,
        after: source.importedValueToman,
      },
      { field: "stock", before: null, after: source.stock },
    ]
  }

  const differences: CatalogImportDifference[] = []
  if (current.title !== source.title) {
    differences.push({
      field: "title",
      before: current.title,
      after: source.title,
    })
  }
  if (current.importedValueToman !== source.importedValueToman) {
    differences.push({
      field: "imported_value_toman",
      before: current.importedValueToman,
      after: source.importedValueToman,
    })
  }
  if (current.stock !== source.stock) {
    differences.push({
      field: "stock",
      before: current.stock,
      after: source.stock,
    })
  }
  return differences
}

const duplicateSkuIndexes = (
  mappedRows: readonly ReturnType<CatalogImportAdapter["mapRow"]>[],
): Set<number> => {
  const occurrences = new Map<string, number[]>()

  mappedRows.forEach((mapped, index) => {
    const stableSku = mapped.accepted ? mapped.row.stableSku : mapped.stableSku
    if (!stableSku) return
    const indexes = occurrences.get(stableSku) ?? []
    indexes.push(index)
    occurrences.set(stableSku, indexes)
  })

  return new Set(
    [...occurrences.values()]
      .filter((indexes) => indexes.length > 1)
      .flat(),
  )
}

const rejectionForDuplicateSku = (): CatalogImportRejection => ({
  field: "sku",
  code: "DUPLICATE_SKU",
  explanation: "Normalized SKU appears more than once in this import",
})

export const createCatalogImportPreview = async (
  input: CreateCatalogImportPreviewInput,
): Promise<CatalogImportPreview> => {
  validateCatalogImportMetadata(input.fileName, input.mediaType)
  if (!input.createdBy.trim()) {
    throw new TypeError("Catalog import preview requires an actor ID")
  }

  const inspection = input.adapter.inspect(input.bytes)
  if (inspection.adapterId !== input.adapter.id) {
    throw new Error("Catalog import adapter inspection label does not match its ID")
  }

  const currentCatalog = normalizeCurrentCatalog(
    await input.currentCatalogReader.listCurrentCatalog(),
  )
  const mappedRows = inspection.records.map(({ record, rowNumber }) =>
    input.adapter.mapRow(record, rowNumber),
  )
  const duplicateIndexes = duplicateSkuIndexes(mappedRows)
  const acceptedSkus = new Set<string>()

  const rows = mappedRows.map((mapped, index): CatalogImportPreviewRow => {
    const source = mapped.accepted ? mapped.row : null
    const sku = mapped.accepted ? mapped.row.stableSku : mapped.stableSku
    const rejections = [
      ...(mapped.accepted ? [] : mapped.rejections),
      ...(duplicateIndexes.has(index) ? [rejectionForDuplicateSku()] : []),
    ]

    if (rejections.length || !source) {
      return {
        rowNumber: mapped.rowNumber,
        sku,
        state: "rejected",
        differences: [],
        rejections,
        rejectionCodes: rejections.map((rejection) => rejection.code),
        original: mapped.original,
        source,
      }
    }

    acceptedSkus.add(source.stableSku)
    const current = currentCatalog.get(source.stableSku)
    const differences = differencesFor(source, current)
    const state: ImportPreviewState = !current
      ? "new"
      : differences.length
        ? "changed"
        : "unchanged"

    return {
      rowNumber: mapped.rowNumber,
      sku: source.stableSku,
      state,
      differences,
      rejections: [],
      rejectionCodes: [],
      original: mapped.original,
      source,
    }
  })

  const warnings: CatalogImportSummaryWarning[] = [...currentCatalog.keys()]
    .filter((sku) => !acceptedSkus.has(sku))
    .sort((left, right) => left.localeCompare(right))
    .map((sku) => ({
      code: "MISSING_CURRENT_SKU",
      sku,
      explanation: "Current SKU is absent from this file and will not be changed",
    }))

  const countState = (state: ImportPreviewState) =>
    rows.filter((row) => row.state === state).length
  const summary: CatalogImportPreviewSummary = {
    totalRows: rows.length,
    newCount: countState("new"),
    changedCount: countState("changed"),
    unchangedCount: countState("unchanged"),
    warningCount: warnings.length + countState("warning"),
    rejectedCount: countState("rejected"),
    warnings,
  }
  const previewVersion = 1
  const sourceFileName = normalizeCatalogImportFileName(input.fileName)
  const sourceMediaType = input.mediaType
    .split(";", 1)[0]
    .trim()
    .toLocaleLowerCase("en-US")
  const persisted = await input.persistence.createPreviewSnapshot({
    adapterId: input.adapter.id,
    previewVersion,
    digestSha256: inspection.digestSha256,
    byteCount: inspection.byteCount,
    sourceFileName,
    sourceMediaType,
    createdBy: input.createdBy.trim(),
    summary,
    rows,
  })

  return {
    runId: persisted.id,
    adapterId: input.adapter.id,
    previewVersion,
    digestSha256: inspection.digestSha256,
    byteCount: inspection.byteCount,
    sourceFileName,
    sourceMediaType,
    rows,
    summary,
  }
}
