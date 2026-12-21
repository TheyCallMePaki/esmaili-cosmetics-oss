import { upsertVariantPricesWorkflow } from "@medusajs/medusa/core-flows"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { createCatalogImportPreview } from "../../src/lib/catalog-import/preview"
import { syntheticCatalogImportAdapter } from "../../src/lib/catalog-import/synthetic-adapter"
import { CATALOG_IMPORT_MODULE } from "../../src/modules/catalog-import"
import type CatalogImportModuleService from "../../src/modules/catalog-import/service"
import { CATALOG_PRICING_MODULE } from "../../src/modules/catalog-pricing"
import type CatalogPricingModuleService from "../../src/modules/catalog-pricing/service"

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("catalog import preview integration", () => {
      it("persists only the import journal and leaves Medusa commerce records unchanged", async () => {
        const container = getContainer()
        const productService = container.resolve(Modules.PRODUCT)
        const inventoryService = container.resolve(Modules.INVENTORY)
        const pricingService = container.resolve(Modules.PRICING)
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const importService =
          container.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
        const catalogPricingService =
          container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)

        const product = await productService.createProducts({
          title: "Original import product",
          handle: "original-import-product",
          status: "draft",
        })
        const variant = await productService.createProductVariants({
          product_id: product.id,
          title: "Original variant",
          sku: "IMPORT-PREVIEW-1",
          manage_inventory: false,
        })
        const inventoryItem = await inventoryService.createInventoryItems({
          sku: "IMPORT-PREVIEW-INVENTORY-1",
          title: "Original inventory item",
          requires_shipping: true,
        })
        await upsertVariantPricesWorkflow(container).run({
          input: {
            variantPrices: [
              {
                variant_id: variant.id,
                product_id: product.id,
                prices: [{ amount: 1_000_000, currency_code: "irr" }],
              },
            ],
            previousVariantIds: [],
          },
        })
        const priceSource = await catalogPricingService.createVariantPriceSources({
          stable_sku: variant.sku!,
          product_id: product.id,
          product_variant_id: variant.id,
          imported_value_toman: 100_000,
          selling_price_toman: 100_000,
          source_import_row_id: "improw_before_preview",
        })

        const inputBytes = new TextEncoder().encode(
          "sku,title,imported_value_toman,stock\nIMPORT-PREVIEW-1,Changed by file,125000,8\n",
        )
        const preview = await createCatalogImportPreview({
          adapter: syntheticCatalogImportAdapter,
          bytes: inputBytes,
          fileName: "synthetic-preview.csv",
          mediaType: "text/csv",
          createdBy: "user_importer",
          currentCatalogReader: {
            listCurrentCatalog: async () => [
              {
                stableSku: variant.sku!,
                title: product.title,
                importedValueToman: 100_000,
                stock: 0,
              },
            ],
          },
          persistence: {
            createPreviewSnapshot: (snapshot) =>
              importService.createPreviewSnapshot(snapshot),
          },
        })

        expect(preview).toMatchObject({
          adapterId: "synthetic-v1",
          summary: {
            totalRows: 1,
            changedCount: 1,
            newCount: 0,
            unchangedCount: 0,
            rejectedCount: 0,
          },
          rows: [
            expect.objectContaining({
              sku: "IMPORT-PREVIEW-1",
              state: "changed",
              differences: [
                {
                  field: "title",
                  before: "Original import product",
                  after: "Changed by file",
                },
                {
                  field: "imported_value_toman",
                  before: 100_000,
                  after: 125_000,
                },
                { field: "stock", before: 0, after: 8 },
              ],
            }),
          ],
        })
        expect(
          await importService.retrieveImportRun(preview.runId, {
            relations: ["rows"],
          }),
        ).toMatchObject({
          adapter_id: "synthetic-v1",
          source_digest_sha256: preview.digestSha256,
          rows: [expect.objectContaining({ state: "changed" })],
        })

        expect(await productService.retrieveProduct(product.id)).toMatchObject({
          title: "Original import product",
          handle: "original-import-product",
          status: "draft",
        })
        expect(await productService.retrieveProductVariant(variant.id)).toMatchObject({
          title: "Original variant",
          sku: "IMPORT-PREVIEW-1",
          manage_inventory: false,
        })
        expect(await inventoryService.retrieveInventoryItem(inventoryItem.id)).toMatchObject({
          sku: "IMPORT-PREVIEW-INVENTORY-1",
          title: "Original inventory item",
        })
        expect(
          await catalogPricingService.retrieveVariantPriceSource(priceSource.id),
        ).toMatchObject({
          imported_value_toman: 100_000,
          selling_price_toman: 100_000,
          source_import_row_id: "improw_before_preview",
        })

        const { data: links } = await query.graph({
          entity: "product_variant_price_set",
          fields: ["variant_id", "price_set_id"],
          filters: { variant_id: variant.id },
        })
        const priceSet = await pricingService.retrievePriceSet(
          links[0].price_set_id,
          { relations: ["prices"] },
        )
        expect(priceSet.prices).toEqual([
          expect.objectContaining({ amount: 1_000_000, currency_code: "irr" }),
        ])
      })
    })
  },
})

jest.setTimeout(300_000)
