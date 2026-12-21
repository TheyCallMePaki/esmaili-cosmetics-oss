import { normalizeSku } from "@esmaili/catalog-domain"
import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import type { PersistCatalogImportPreviewInput } from "../../lib/catalog-import/preview"
import { MAX_IMPORT_BYTES } from "../../lib/catalog-import/validate-file"
import { ImportRow } from "./models/import-row"
import { ImportRun } from "./models/import-run"
import type {
  CatalogImportConfirmationSummary,
  ImportRunConfirmationSnapshot,
} from "./types"

const CatalogImportServiceBase = MedusaService({ ImportRun, ImportRow })

class CatalogImportModuleService extends CatalogImportServiceBase {
  private readonly unsafeCreateImportRuns: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeCreateImportRows: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeDeleteImportRuns: (
    data: any,
    ...rest: any[]
  ) => Promise<any>
  private readonly unsafeUpdateImportRuns: (
    data: any,
    ...rest: any[]
  ) => Promise<any>

  constructor(...args: any[]) {
    super(...args)
    this.unsafeCreateImportRuns = this.createImportRuns.bind(this) as (
      data: any,
      ...rest: any[]
    ) => Promise<any>
    this.unsafeCreateImportRows = this.createImportRows.bind(this) as (
      data: any,
      ...rest: any[]
    ) => Promise<any>
    this.unsafeDeleteImportRuns = this.deleteImportRuns.bind(this) as (
      data: any,
      ...rest: any[]
    ) => Promise<any>
    this.unsafeUpdateImportRuns = this.updateImportRuns.bind(this) as (
      data: any,
      ...rest: any[]
    ) => Promise<any>

    const immutable = async () => {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Catalog import preview snapshots are immutable",
      )
    }
    const createOnlyThroughSnapshot = async () => {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Catalog import records must be created through createPreviewSnapshot",
      )
    }

    for (const method of ["createImportRuns", "createImportRows"]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: createOnlyThroughSnapshot,
      })
    }
    for (const method of [
      "updateImportRuns",
      "updateImportRows",
      "deleteImportRuns",
      "deleteImportRows",
      "softDeleteImportRuns",
      "softDeleteImportRows",
    ]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: immutable,
      })
    }
  }

  private validatePreviewSnapshot(input: PersistCatalogImportPreviewInput) {
    if (input.adapterId !== "synthetic-v1") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import adapter must be labelled synthetic-v1",
      )
    }
    if (input.previewVersion !== 1) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import preview version must be 1",
      )
    }
    if (!/^[a-f0-9]{64}$/u.test(input.digestSha256)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import digest must be lowercase SHA-256",
      )
    }
    if (
      !Number.isSafeInteger(input.byteCount) ||
      input.byteCount <= 0 ||
      input.byteCount > MAX_IMPORT_BYTES
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import byte count is outside the allowed range",
      )
    }
    if (!input.createdBy.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import preview requires an actor ID",
      )
    }

    const stateCount = (state: PersistCatalogImportPreviewInput["rows"][number]["state"]) =>
      input.rows.filter((row) => row.state === state).length
    const summaryCountsAreValid =
      input.summary.totalRows === input.rows.length &&
      input.summary.newCount === stateCount("new") &&
      input.summary.changedCount === stateCount("changed") &&
      input.summary.unchangedCount === stateCount("unchanged") &&
      input.summary.warningCount ===
        stateCount("warning") + input.summary.warnings.length &&
      input.summary.rejectedCount === stateCount("rejected")
    if (!summaryCountsAreValid) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import summary counts do not match its row snapshot",
      )
    }

    const rowNumbers = input.rows.map((row) => row.rowNumber)
    if (
      rowNumbers.some((rowNumber) => !Number.isSafeInteger(rowNumber) || rowNumber <= 1) ||
      new Set(rowNumbers).size !== rowNumbers.length
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import row numbers must be unique positive data-row numbers",
      )
    }

    for (const row of input.rows) {
      const rejectionCodes = row.rejections.map((rejection) => rejection.code)
      if (
        rejectionCodes.length !== row.rejectionCodes.length ||
        rejectionCodes.some((code, index) => code !== row.rejectionCodes[index])
      ) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Catalog import row ${row.rowNumber} rejection codes are inconsistent`,
        )
      }
      if ((row.state === "rejected") !== (row.rejections.length > 0)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Catalog import row ${row.rowNumber} rejection state is inconsistent`,
        )
      }
      if (row.source) {
        if (normalizeSku(row.source.stableSku) !== row.sku) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `Catalog import row ${row.rowNumber} stable SKU is inconsistent`,
          )
        }
        if (
          !Number.isSafeInteger(row.source.importedValueToman) ||
          row.source.importedValueToman < 0 ||
          !Number.isSafeInteger(row.source.stock) ||
          row.source.stock < 0
        ) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `Catalog import row ${row.rowNumber} contains invalid numeric facts`,
          )
        }
      } else if (row.state !== "rejected") {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Catalog import row ${row.rowNumber} requires normalized source facts`,
        )
      }
    }
  }

  async createPreviewSnapshot(input: PersistCatalogImportPreviewInput) {
    this.validatePreviewSnapshot(input)

    const run = await this.unsafeCreateImportRuns({
      adapter_id: input.adapterId,
      preview_version: input.previewVersion,
      source_digest_sha256: input.digestSha256,
      source_byte_count: input.byteCount,
      source_file_name: input.sourceFileName,
      source_media_type: input.sourceMediaType,
      created_by: input.createdBy,
      total_rows: input.summary.totalRows,
      new_count: input.summary.newCount,
      changed_count: input.summary.changedCount,
      unchanged_count: input.summary.unchangedCount,
      warning_count: input.summary.warningCount,
      rejected_count: input.summary.rejectedCount,
      summary_warnings: input.summary.warnings,
    })

    try {
      if (input.rows.length) {
        await this.unsafeCreateImportRows(
          input.rows.map((row) => ({
            import_run_id: run.id,
            adapter_id: input.adapterId,
            row_number: row.rowNumber,
            state: row.state,
            stable_sku: row.sku,
            source_title: row.source?.title ?? null,
            source_imported_value_toman:
              row.source?.importedValueToman ?? null,
            source_stock: row.source?.stock ?? null,
            original_values: row.original,
            differences: row.differences,
            rejections: row.rejections,
          })),
        )
      }
    } catch (error) {
      await this.unsafeDeleteImportRuns(run.id)
      throw error
    }

    return run
  }

  async beginConfirmation(input: {
    id: string
    digest_sha256: string
    preview_version: number
    actor_id: string
    occurred_at: Date | string
  }): Promise<
    | {
        mode: "apply"
        run: any
        snapshot: ImportRunConfirmationSnapshot
      }
    | { mode: "replay"; summary: CatalogImportConfirmationSummary }
  > {
    if (!input.actor_id.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import confirmation requires an actor ID",
      )
    }
    const occurredAt = new Date(input.occurred_at)
    if (Number.isNaN(occurredAt.valueOf())) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import confirmation requires a valid timestamp",
      )
    }

    const run = await this.retrieveImportRun(input.id)
    if (run.adapter_id !== "synthetic-v1") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import adapter must be labelled synthetic-v1",
      )
    }
    if (run.source_digest_sha256 !== input.digest_sha256) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import confirmation digest does not match the reviewed preview",
      )
    }
    if (run.preview_version !== input.preview_version) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import confirmation version does not match the reviewed preview",
      )
    }
    if (run.status === "invalidated") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Catalog import preview has been invalidated",
      )
    }
    if (run.status === "confirmed") {
      if (!run.confirmation_summary) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          "Confirmed catalog import is missing its stored summary",
        )
      }
      return {
        mode: "replay",
        summary: run.confirmation_summary as CatalogImportConfirmationSummary,
      }
    }
    if (run.status === "confirming") {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Catalog import confirmation is already in progress",
      )
    }

    const snapshot: ImportRunConfirmationSnapshot = {
      status: run.status,
      confirmed_by: run.confirmed_by ?? null,
      confirmed_at: run.confirmed_at ?? null,
      confirmation_summary:
        (run.confirmation_summary as CatalogImportConfirmationSummary | null) ?? null,
      invalidated_reason: run.invalidated_reason ?? null,
    }
    const updated = await this.unsafeUpdateImportRuns({
      id: run.id,
      status: "confirming",
      confirmed_by: input.actor_id,
      confirmed_at: null,
      confirmation_summary: null,
      invalidated_reason: null,
    })

    return { mode: "apply", run: updated, snapshot }
  }

  async completeConfirmation(input: {
    id: string
    actor_id: string
    occurred_at: Date | string
    summary: CatalogImportConfirmationSummary
  }) {
    const run = await this.retrieveImportRun(input.id)
    if (run.status !== "confirming" || run.confirmed_by !== input.actor_id) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Catalog import is not confirming for this actor",
      )
    }
    const counts = [
      input.summary.createdCount,
      input.summary.updatedCount,
      input.summary.unchangedCount,
      input.summary.rejectedCount,
      input.summary.missingCount,
    ]
    if (
      input.summary.runId !== run.id ||
      input.summary.digestSha256 !== run.source_digest_sha256 ||
      input.summary.previewVersion !== run.preview_version ||
      counts.some((count) => !Number.isSafeInteger(count) || count < 0)
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import confirmation summary is inconsistent",
      )
    }

    return this.unsafeUpdateImportRuns({
      id: run.id,
      status: "confirmed",
      confirmed_by: input.actor_id,
      confirmed_at: new Date(input.occurred_at),
      confirmation_summary: input.summary,
      invalidated_reason: null,
    })
  }

  async restoreConfirmationState(input: {
    id: string
    snapshot: ImportRunConfirmationSnapshot
  }) {
    return this.unsafeUpdateImportRuns({ id: input.id, ...input.snapshot })
  }

  async invalidatePreview(input: { id: string; reason: string }) {
    if (!input.reason.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog import invalidation requires a reason",
      )
    }
    const run = await this.retrieveImportRun(input.id)
    if (run.status === "confirmed") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "A confirmed catalog import cannot be invalidated",
      )
    }
    return this.unsafeUpdateImportRuns({
      id: run.id,
      status: "invalidated",
      invalidated_reason: input.reason,
    })
  }
}

export default CatalogImportModuleService
