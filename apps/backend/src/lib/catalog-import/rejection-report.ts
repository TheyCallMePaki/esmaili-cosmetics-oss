import { escapeSpreadsheetCell } from "./parse-csv"

type RejectedImportRow = {
  row_number: number
  original_values: Record<string, string>
  rejections: Array<{
    field: string
    code: string
    explanation: string
  }>
}

const csvCell = (value: string | number) => {
  const safe = escapeSpreadsheetCell(String(value))
  return `"${safe.replace(/"/gu, '""')}"`
}

export const createRejectedRowsCsv = (rows: RejectedImportRow[]): string => {
  const headers = [
    "row_number",
    "original_sku",
    "original_title",
    "original_imported_value_toman",
    "original_stock",
    "field",
    "code",
    "explanation",
  ]
  const lines = [headers.map(csvCell).join(",")]
  for (const row of rows.sort((left, right) => left.row_number - right.row_number)) {
    for (const rejection of row.rejections) {
      lines.push(
        [
          row.row_number,
          row.original_values.sku ?? "",
          row.original_values.title ?? "",
          row.original_values.imported_value_toman ?? "",
          row.original_values.stock ?? "",
          rejection.field,
          rejection.code,
          rejection.explanation,
        ]
          .map(csvCell)
          .join(","),
      )
    }
  }
  return `${lines.join("\r\n")}\r\n`
}
