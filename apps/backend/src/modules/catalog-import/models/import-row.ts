import type { CatalogImportDifference } from "@esmaili/catalog-domain"
import { model } from "@medusajs/framework/utils"
import type { CatalogImportRejection } from "../../../lib/catalog-import/adapter"
import { ImportRun } from "./import-run"

export const ImportRow = model
  .define("import_row", {
    id: model.id({ prefix: "irow" }).primaryKey(),
    import_run: model.belongsTo(() => ImportRun, {
      mappedBy: "rows",
    }),
    adapter_id: model.text(),
    row_number: model.number(),
    state: model.enum(["new", "changed", "unchanged", "warning", "rejected"]),
    stable_sku: model.text().nullable(),
    source_title: model.text().nullable(),
    source_imported_value_toman: model.bigNumber().nullable(),
    source_stock: model.number().nullable(),
    original_values: model.json<Record<string, string>>(),
    differences: model.json<CatalogImportDifference[]>(),
    rejections: model.json<CatalogImportRejection[]>(),
  })
  .checks([
    { name: "import_row_number_positive", expression: "row_number > 0" },
    {
      name: "import_row_imported_value_non_negative",
      expression:
        "source_imported_value_toman IS NULL OR source_imported_value_toman >= 0",
    },
    {
      name: "import_row_stock_non_negative",
      expression: "source_stock IS NULL OR source_stock >= 0",
    },
  ])
  .indexes([
    {
      name: "IDX_import_row_run_number_unique",
      on: ["import_run_id", "row_number"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_import_row_run_state",
      on: ["import_run_id", "state"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_import_row_stable_sku",
      on: ["stable_sku"],
      where: "deleted_at IS NULL AND stable_sku IS NOT NULL",
    },
  ])

export default ImportRow
