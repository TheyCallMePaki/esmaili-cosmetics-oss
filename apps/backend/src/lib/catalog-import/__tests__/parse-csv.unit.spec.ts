import {
  CsvParseError,
  escapeSpreadsheetCell,
  parseCsv,
} from "../parse-csv"

const captureError = (run: () => unknown): CsvParseError => {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(CsvParseError)
    return error as CsvParseError
  }
  throw new Error("Expected CSV parsing to fail")
}

describe("bounded CSV parsing", () => {
  it("parses quoted commas, escaped quotes, multiline fields, and CRLF", () => {
    const parsed = parseCsv(
      'sku,title,imported_value_toman,stock\r\n"A,1","Cream ""One""",1000,2\r\nB-2,"line one\nline two",2000,3\r\n',
    )

    expect(parsed.headers).toEqual([
      "sku",
      "title",
      "imported_value_toman",
      "stock",
    ])
    expect(parsed.records).toEqual([
      {
        rowNumber: 2,
        record: {
          sku: "A,1",
          title: 'Cream "One"',
          imported_value_toman: "1000",
          stock: "2",
        },
      },
      {
        rowNumber: 3,
        record: {
          sku: "B-2",
          title: "line one\nline two",
          imported_value_toman: "2000",
          stock: "3",
        },
      },
    ])
  })

  it.each([
    ["unclosed quoted field", 'sku,title\nA-1,"Cream\n', "CSV_QUOTE_UNCLOSED"],
    ["quote inside an unquoted field", 'sku,title\nA-1,Cr"eam\n', "CSV_QUOTE_INVALID"],
    ["content after a closing quote", 'sku,title\nA-1,"Cream"x\n', "CSV_QUOTE_INVALID"],
    ["wrong column count", "sku,title\nA-1\n", "CSV_COLUMN_COUNT_INVALID"],
  ])("rejects %s", (_label, input, code) => {
    expect(captureError(() => parseCsv(input))).toMatchObject({ code })
  })

  it("rejects empty and duplicate normalized headers", () => {
    expect(captureError(() => parseCsv("sku,,stock\nA-1,Cream,1\n"))).toMatchObject({
      code: "CSV_HEADER_EMPTY",
    })
    expect(
      captureError(() => parseCsv("sku,title, SKU \nA-1,Cream,A-1\n")),
    ).toMatchObject({ code: "CSV_HEADER_DUPLICATE" })
  })

  it("caps record bytes and data-row count", () => {
    expect(
      captureError(() =>
        parseCsv("sku,title\nA-1,1234567890\n", { maxRowBytes: 8 }),
      ),
    ).toMatchObject({ code: "CSV_ROW_TOO_LARGE" })
    expect(
      captureError(() =>
        parseCsv("sku,title\nA-1,One\nA-2,Two\n", { maxRows: 1 }),
      ),
    ).toMatchObject({ code: "CSV_TOO_MANY_ROWS" })
  })

  it("escapes formula-leading values in downloadable report cells", () => {
    for (const value of ["=2+2", "+SUM(A1:A2)", "-1+2", "@cmd", "  =HYPERLINK()", "\tcmd"]) {
      expect(escapeSpreadsheetCell(value)).toBe(`'${value}`)
    }
    expect(escapeSpreadsheetCell("ordinary text")).toBe("ordinary text")
    expect(escapeSpreadsheetCell("'already escaped")).toBe("'already escaped")
  })
})
