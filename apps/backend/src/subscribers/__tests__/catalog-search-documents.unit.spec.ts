import catalogSearchDocumentsHandler, {
  config,
  rebuildCatalogSearchForProduct,
} from "../catalog-search-documents"

describe("catalog search document product subscriber", () => {
  it("rebuilds one affected product through the idempotent workflow", async () => {
    const run = jest.fn().mockResolvedValue({ result: { rebuilt: 1 } })
    const workflowFactory = jest.fn(() => ({ run }))
    const rebuiltAt = new Date("2026-09-16T00:00:00.000Z")

    await rebuildCatalogSearchForProduct({
      container: {} as any,
      productId: "prod_123",
      rebuiltAt,
      workflowFactory: workflowFactory as any,
    })

    expect(workflowFactory).toHaveBeenCalledWith({})
    expect(run).toHaveBeenCalledWith({
      input: {
        product_ids: ["prod_123"],
        rebuilt_at: rebuiltAt,
      },
    })
  })

  it("subscribes to create, update, and delete product facts", async () => {
    expect(config.event).toEqual([
      "product.created",
      "product.updated",
      "product.deleted",
    ])
    expect(typeof catalogSearchDocumentsHandler).toBe("function")
  })
})
