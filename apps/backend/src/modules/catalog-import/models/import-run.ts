import { model } from "@medusajs/framework/utils"
import type { CatalogImportSummaryWarning } from "../../../lib/catalog-import/preview"
import type { CatalogImportConfirmationSummary } from "../types"
import { ImportRow } from "./import-row"

export const ImportRun = model
  .define("import_run", {
    id: model.id({ prefix: "irun" }).primaryKey(),
    adapter_id: model.text(),
    status: model
      .enum(["preview", "confirming", "confirmed", "invalidated"])
      .default("preview"),
    preview_version: model.number().default(1),
    source_digest_sha256: model.text(),
    source_byte_count: model.number(),
    source_file_name: model.text(),
    source_media_type: model.text(),
    created_by: model.text(),
    confirmed_by: model.text().nullable(),
    confirmed_at: model.dateTime().nullable(),
    confirmation_summary: model.json<CatalogImportConfirmationSummary>().nullable(),
    invalidated_reason: model.text().nullable(),
    total_rows: model.number(),
    new_count: model.number(),
    changed_count: model.number(),
    unchanged_count: model.number(),
    warning_count: model.number(),
    rejected_count: model.number(),
    summary_warnings: model.json<CatalogImportSummaryWarning[]>(),
    rows: model.hasMany(() => ImportRow, {
      mappedBy: "import_run",
    }),
  })
  .cascades({ delete: ["rows"] })
  .checks([
    { name: "import_run_preview_version_positive", expression: "preview_version > 0" },
    { name: "import_run_source_bytes_positive", expression: "source_byte_count > 0" },
    { name: "import_run_total_rows_non_negative", expression: "total_rows >= 0" },
    { name: "import_run_new_count_non_negative", expression: "new_count >= 0" },
    { name: "import_run_changed_count_non_negative", expression: "changed_count >= 0" },
    {
      name: "import_run_unchanged_count_non_negative",
      expression: "unchanged_count >= 0",
    },
    { name: "import_run_warning_count_non_negative", expression: "warning_count >= 0" },
    {
      name: "import_run_rejected_count_non_negative",
      expression: "rejected_count >= 0",
    },
  ])
  .indexes([
    {
      name: "IDX_import_run_digest",
      on: ["source_digest_sha256"],
      where: "deleted_at IS NULL",
    },
  ])

export default ImportRun
