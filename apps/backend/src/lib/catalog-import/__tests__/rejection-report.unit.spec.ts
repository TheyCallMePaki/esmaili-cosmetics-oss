import { createRejectedRowsCsv } from "../rejection-report"

describe("rejected catalog import report", () => {
  it("emits one deterministic safe row per rejection", () => {
    expect(
      createRejectedRowsCsv([
        {
          row_number: 3,
          original_values: {
            sku: "=BAD()",
            title: "+Rejected",
            imported_value_toman: "100",
            stock: "1",
          },
          rejections: [
            {
              field: "sku",
              code: "SKU_INVALID",
              explanation: "@unsafe explanation",
            },
          ],
        },
      ]),
    ).toBe(
      '"row_number","original_sku","original_title","original_imported_value_toman","original_stock","field","code","explanation"\r\n' +
        '"3","\'=BAD()","\'+Rejected","100","1","sku","SKU_INVALID","\'@unsafe explanation"\r\n',
    )
  })
})
