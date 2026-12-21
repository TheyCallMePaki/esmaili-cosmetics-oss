/* eslint-disable @medusajs/use-medusa-error-not-generic-error -- Pure parser code must not depend on Medusa. */

export const MAX_IMPORT_ROWS = 10_000
export const MAX_CSV_ROW_BYTES = 64 * 1024

export type CsvParseCode =
  | "CSV_EMPTY"
  | "CSV_QUOTE_UNCLOSED"
  | "CSV_QUOTE_INVALID"
  | "CSV_HEADER_EMPTY"
  | "CSV_HEADER_DUPLICATE"
  | "CSV_COLUMN_COUNT_INVALID"
  | "CSV_ROW_TOO_LARGE"
  | "CSV_TOO_MANY_ROWS"

export class CsvParseError extends Error {
  readonly code: CsvParseCode
  readonly rowNumber: number | null

  constructor(code: CsvParseCode, message: string, rowNumber: number | null = null) {
    super(message)
    this.name = "CsvParseError"
    this.code = code
    this.rowNumber = rowNumber
  }
}

export type CsvRecord = Readonly<{
  rowNumber: number
  record: Readonly<Record<string, string>>
}>

export type ParsedCsv = Readonly<{
  headers: readonly string[]
  records: readonly CsvRecord[]
}>

export type ParseCsvOptions = Readonly<{
  maxRows?: number
  maxRowBytes?: number
}>

type ParsedRow = Readonly<{
  rowNumber: number
  values: readonly string[]
}>

const byteLength = (value: string): number => new TextEncoder().encode(value).byteLength

const parseRows = (text: string, maxRowBytes: number): ParsedRow[] => {
  const rows: ParsedRow[] = []
  let values: string[] = []
  let field = ""
  let quoted = false
  let afterQuote = false
  let rowStart = 0

  const finishField = () => {
    values.push(field)
    field = ""
    afterQuote = false
  }

  const finishRow = (end: number) => {
    const rowNumber = rows.length + 1
    if (byteLength(text.slice(rowStart, end)) > maxRowBytes) {
      throw new CsvParseError(
        "CSV_ROW_TOO_LARGE",
        `CSV row ${rowNumber} exceeds ${maxRowBytes} bytes`,
        rowNumber,
      )
    }
    finishField()
    rows.push({ rowNumber, values })
    values = []
  }

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]

    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
          afterQuote = true
        }
      } else {
        field += character
      }
      continue
    }

    if (afterQuote) {
      if (character === ",") {
        finishField()
        continue
      }
      if (character !== "\n" && character !== "\r") {
        throw new CsvParseError(
          "CSV_QUOTE_INVALID",
          `CSV row ${rows.length + 1} contains content after a closing quote`,
          rows.length + 1,
        )
      }
    } else if (character === ",") {
      finishField()
      continue
    } else if (character === '"') {
      if (field.length > 0) {
        throw new CsvParseError(
          "CSV_QUOTE_INVALID",
          `CSV row ${rows.length + 1} contains a quote inside an unquoted field`,
          rows.length + 1,
        )
      }
      quoted = true
      continue
    } else if (character !== "\n" && character !== "\r") {
      field += character
      continue
    }

    const end = character === "\r" && text[index + 1] === "\n" ? index + 2 : index + 1
    finishRow(end)
    if (character === "\r" && text[index + 1] === "\n") index += 1
    rowStart = end
  }

  if (quoted) {
    throw new CsvParseError(
      "CSV_QUOTE_UNCLOSED",
      `CSV row ${rows.length + 1} has an unclosed quoted field`,
      rows.length + 1,
    )
  }

  if (rowStart < text.length || values.length > 0 || field.length > 0 || afterQuote) {
    finishRow(text.length)
  }

  return rows
}

export const parseCsv = (
  text: string,
  options: ParseCsvOptions = {},
): ParsedCsv => {
  const maxRows = options.maxRows ?? MAX_IMPORT_ROWS
  const maxRowBytes = options.maxRowBytes ?? MAX_CSV_ROW_BYTES

  if (!Number.isSafeInteger(maxRows) || maxRows < 0) {
    throw new RangeError("CSV maximum row count must be a non-negative safe integer")
  }
  if (!Number.isSafeInteger(maxRowBytes) || maxRowBytes <= 0) {
    throw new RangeError("CSV maximum row bytes must be a positive safe integer")
  }

  const rows = parseRows(text, maxRowBytes)
  if (!rows.length) {
    throw new CsvParseError("CSV_EMPTY", "CSV must contain a header row")
  }

  const headers = [...rows[0].values]
  const normalizedHeaders = headers.map((header) =>
    header.trim().toLocaleLowerCase("en-US"),
  )
  if (normalizedHeaders.some((header) => !header)) {
    throw new CsvParseError("CSV_HEADER_EMPTY", "CSV headers cannot be empty", 1)
  }
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    throw new CsvParseError(
      "CSV_HEADER_DUPLICATE",
      "CSV headers must be unique after normalization",
      1,
    )
  }

  const dataRows = rows.slice(1)
  if (dataRows.length > maxRows) {
    throw new CsvParseError(
      "CSV_TOO_MANY_ROWS",
      `CSV cannot contain more than ${maxRows} data rows`,
    )
  }

  const records = dataRows.map((row): CsvRecord => {
    if (row.values.length !== headers.length) {
      throw new CsvParseError(
        "CSV_COLUMN_COUNT_INVALID",
        `CSV row ${row.rowNumber} has ${row.values.length} columns; expected ${headers.length}`,
        row.rowNumber,
      )
    }

    return {
      rowNumber: row.rowNumber,
      record: Object.fromEntries(
        headers.map((header, index) => [header, row.values[index]]),
      ),
    }
  })

  return { headers, records }
}

const FORMULA_LEADING_VALUE = /^(?:[\t\r\n]|\s*[=+\-@])/u

export const escapeSpreadsheetCell = (value: string): string =>
  FORMULA_LEADING_VALUE.test(value) ? `'${value}` : value
