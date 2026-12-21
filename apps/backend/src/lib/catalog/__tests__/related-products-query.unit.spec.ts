import { MedusaError } from "@medusajs/framework/utils"
import {
  createMedusaRelatedProductsQueryAdapter,
  isRelatedProductAvailable,
} from "../related-products-query"

describe("Medusa related-products query adapter", () => {
  it("maps published product profiles and inventory into the pure selector", async () => {
    const graph = jest.fn().mockResolvedValue({
      data: [
        {
          id: "current",
          status: "published",
          product_profile: {
            is_featured: false,
            brand: { id: "brand-a" },
            product_concerns: [{ concern_id: "dry" }],
          },
          variants: [{ manage_inventory: false }],
        },
        {
          id: "purpose",
          status: "published",
          product_profile: {
            is_featured: true,
            brand: { id: "brand-b" },
            product_concerns: [{ concern_id: "dry" }],
          },
          variants: [
            {
              manage_inventory: true,
              inventory_items: [
                {
                  inventory: {
                    location_levels: [
                      { stocked_quantity: 3, reserved_quantity: 1 },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "brand",
          status: "published",
          product_profile: {
            is_featured: false,
            brand: { id: "brand-a" },
            product_concerns: [],
          },
          variants: [{ manage_inventory: true, allow_backorder: true }],
        },
      ],
    })
    const adapter = createMedusaRelatedProductsQueryAdapter({
      resolve: jest.fn().mockReturnValue({ graph }),
    } as any)

    const result = await adapter.selectForProduct("current", ["sc_store"])

    expect(result.samePurpose.map((item) => item.id)).toEqual(["purpose"])
    expect(result.sameBrand?.id).toBe("brand")
    expect(graph).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "product",
        filters: {
          status: "published",
          sales_channels: { id: ["sc_store"] },
        },
      }),
    )
  })

  it("treats reserved inventory as unavailable and fails closed for an unknown product", async () => {
    expect(
      isRelatedProductAvailable({
        id: "out",
        status: "published",
        variants: [
          {
            manage_inventory: true,
            inventory_items: [
              {
                inventory: {
                  location_levels: [
                    { stocked_quantity: 2, reserved_quantity: 2 },
                  ],
                },
              },
            ],
          },
        ],
      }),
    ).toBe(false)

    const adapter = createMedusaRelatedProductsQueryAdapter({
      resolve: jest.fn().mockReturnValue({
        graph: jest.fn().mockResolvedValue({ data: [] }),
      }),
    } as any)
    await expect(
      adapter.selectForProduct("missing", ["sc_store"]),
    ).rejects.toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
    })
    await expect(adapter.selectForProduct("missing", [])).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
    })
  })
})
