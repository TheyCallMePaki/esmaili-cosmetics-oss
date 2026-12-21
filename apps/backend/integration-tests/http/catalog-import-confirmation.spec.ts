import {
  createInventoryLevelsWorkflow,
  createProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { CATALOG_IMPORT_MODULE } from "../../src/modules/catalog-import"
import type CatalogImportModuleService from "../../src/modules/catalog-import/service"
import { CATALOG_PRICING_MODULE } from "../../src/modules/catalog-pricing"
import type CatalogPricingModuleService from "../../src/modules/catalog-pricing/service"
import { OPERATIONS_MODULE } from "../../src/modules/operations"
import OperationsModuleService from "../../src/modules/operations/service"
import { confirmCatalogImportWorkflow } from "../../src/workflows/catalog-import/confirm-import"

const row = (
  rowNumber: number,
  sku: string,
  title: string,
  importedValueToman: number,
  stock: number,
  state: "new" | "changed" | "unchanged",
  before?: { title: string; importedValueToman: number; stock: number },
) => ({
  rowNumber,
  sku,
  state,
  differences:
    state === "unchanged"
      ? []
      : ([
          { field: "title", before: before?.title ?? null, after: title },
          {
            field: "imported_value_toman",
            before: before?.importedValueToman ?? null,
            after: importedValueToman,
          },
          { field: "stock", before: before?.stock ?? null, after: stock },
        ] as const),
  rejections: [],
  rejectionCodes: [],
  original: {
    sku,
    title,
    imported_value_toman: String(importedValueToman),
    stock: String(stock),
  },
  source: { stableSku: sku, title, importedValueToman, stock },
})

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("confirmed catalog import workflow", () => {
      it("creates, updates, preserves, rejects, warns, audits, and replays idempotently", async () => {
        const container = getContainer()
        const query = container.resolve(ContainerRegistrationKeys.QUERY)
        const productService = container.resolve(Modules.PRODUCT) as any
        const inventoryService = container.resolve(Modules.INVENTORY) as any
        const fulfillmentService = container.resolve(Modules.FULFILLMENT) as any
        const stockLocationService = container.resolve(Modules.STOCK_LOCATION) as any
        const importService = container.resolve<CatalogImportModuleService>(
          CATALOG_IMPORT_MODULE,
        )
        const pricingService = container.resolve<CatalogPricingModuleService>(
          CATALOG_PRICING_MODULE,
        )
        const operationsService = container.resolve<OperationsModuleService>(
          OPERATIONS_MODULE,
        )

        const shippingProfile = await fulfillmentService.createShippingProfiles({
          name: "Import test profile",
          type: "default",
        })
        const stockLocation = await stockLocationService.createStockLocations({
          name: "Import test stock",
        })

        const createManagedCurrent = async (
          sku: string,
          title: string,
          importedValueToman: number,
          stock: number,
        ) => {
          const { result } = await createProductsWorkflow(container).run({
            input: {
              products: [
                {
                  title,
                  status: "draft",
                  shipping_profile_id: shippingProfile.id,
                  options: [{ title: "Imported", values: ["Default"] }],
                  variants: [
                    {
                      title,
                      sku,
                      manage_inventory: true,
                      options: { Imported: "Default" },
                    },
                  ],
                },
              ],
            },
          })
          const product = await productService.retrieveProduct(result[0].id, {
            relations: ["variants"],
          })
          const variant = product.variants[0]
          const { data: links } = await query.graph({
            entity: "product_variant_inventory_item",
            fields: ["variant_id", "inventory_item_id"],
            filters: { variant_id: variant.id },
          })
          await createInventoryLevelsWorkflow(container).run({
            input: {
              inventory_levels: [
                {
                  inventory_item_id: links[0].inventory_item_id,
                  location_id: stockLocation.id,
                  stocked_quantity: stock,
                },
              ],
            },
          })
          await pricingService.createVariantPriceSources({
            stable_sku: sku,
            product_id: product.id,
            product_variant_id: variant.id,
            imported_value_toman: importedValueToman,
            selling_price_toman: null,
            source_import_row_id: `before_${sku}`,
          })
          return { product, variant }
        }

        const changedBefore = {
          title: "Changed before",
          importedValueToman: 100_000,
          stock: 2,
        }
        const changed = await createManagedCurrent(
          "CONFIRM-CHANGED",
          changedBefore.title,
          changedBefore.importedValueToman,
          changedBefore.stock,
        )
        const unchanged = await createManagedCurrent(
          "CONFIRM-UNCHANGED",
          "Unchanged",
          200_000,
          4,
        )
        const missing = await createManagedCurrent(
          "CONFIRM-MISSING",
          "Missing from file",
          300_000,
          6,
        )

        const rows = [
          row(2, "CONFIRM-NEW", "New product", 150_000, 3, "new"),
          row(
            3,
            "CONFIRM-CHANGED",
            "Changed after",
            125_000,
            8,
            "changed",
            changedBefore,
          ),
          row(4, "CONFIRM-UNCHANGED", "Unchanged", 200_000, 4, "unchanged"),
          {
            rowNumber: 5,
            sku: null,
            state: "rejected" as const,
            differences: [],
            rejections: [
              {
                field: "sku" as const,
                code: "SKU_INVALID" as const,
                explanation: "SKU must be a supported stable identifier",
              },
            ],
            rejectionCodes: ["SKU_INVALID" as const],
            original: {
              sku: "=BAD()",
              title: "+Rejected",
              imported_value_toman: "100",
              stock: "1",
            },
            source: null,
          },
        ]
        const previewInput = {
          adapterId: "synthetic-v1",
          previewVersion: 1,
          digestSha256: "c".repeat(64),
          byteCount: 512,
          sourceFileName: "confirm.csv",
          sourceMediaType: "text/csv",
          createdBy: "user_previewer",
          summary: {
            totalRows: 4,
            newCount: 1,
            changedCount: 1,
            unchangedCount: 1,
            warningCount: 1,
            rejectedCount: 1,
            warnings: [
              {
                code: "MISSING_CURRENT_SKU" as const,
                sku: "CONFIRM-MISSING",
                explanation:
                  "Current SKU is absent from this file and will not be changed",
              },
            ],
          },
          rows,
        }
        const run = await importService.createPreviewSnapshot(previewInput)
        const input = {
          run_id: run.id,
          digest_sha256: previewInput.digestSha256,
          preview_version: 1,
          actor_id: "user_confirmer",
          occurred_at: new Date("2026-09-12T01:00:00.000Z"),
          audit_event: {
            action: "catalog.import.confirm" as const,
            target_type: "import_run" as const,
            target_id: run.id,
          },
        }

        const { result: first } = await confirmCatalogImportWorkflow(container).run({
          input,
        })
        expect(first).toEqual({
          runId: run.id,
          digestSha256: previewInput.digestSha256,
          previewVersion: 1,
          createdCount: 1,
          updatedCount: 1,
          unchangedCount: 1,
          rejectedCount: 1,
          missingCount: 1,
        })

        const variants = await productService.listProductVariants({
          sku: ["CONFIRM-NEW", "CONFIRM-CHANGED", "CONFIRM-UNCHANGED"],
        })
        expect(variants).toHaveLength(3)
        const createdVariant = variants.find((variant: any) => variant.sku === "CONFIRM-NEW")
        const createdProduct = await productService.retrieveProduct(
          createdVariant.product_id,
        )
        expect(createdProduct).toMatchObject({ title: "New product", status: "draft" })
        expect(await productService.retrieveProduct(changed.product.id)).toMatchObject({
          title: "Changed after",
          status: "draft",
        })
        expect(await productService.retrieveProduct(unchanged.product.id)).toMatchObject({
          title: "Unchanged",
          status: "draft",
        })
        expect(await productService.retrieveProduct(missing.product.id)).toMatchObject({
          title: "Missing from file",
          status: "draft",
        })

        const sources = await pricingService.listVariantPriceSources({
          stable_sku: ["CONFIRM-NEW", "CONFIRM-CHANGED", "CONFIRM-UNCHANGED"],
        })
        expect(sources).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              stable_sku: "CONFIRM-NEW",
              imported_value_toman: 150_000,
            }),
            expect.objectContaining({
              stable_sku: "CONFIRM-CHANGED",
              imported_value_toman: 125_000,
            }),
            expect.objectContaining({
              stable_sku: "CONFIRM-UNCHANGED",
              imported_value_toman: 200_000,
              source_import_row_id: "before_CONFIRM-UNCHANGED",
            }),
          ]),
        )
        expect(await operationsService.listAuditEvents({ import_run_id: run.id })).toEqual([
          expect.objectContaining({
            actor_id: "user_confirmer",
            action: "catalog.import.confirm",
            target_type: "import_run",
            target_id: run.id,
            digest_sha256: previewInput.digestSha256,
          }),
        ])

        const { result: replay } = await confirmCatalogImportWorkflow(container).run({
          input: { ...input, actor_id: "user_replayer" },
        })
        expect(replay).toEqual(first)
        expect(await operationsService.listAuditEvents({ import_run_id: run.id })).toHaveLength(1)

        const secondRun = await importService.createPreviewSnapshot(previewInput)
        const secondInput = {
          ...input,
          run_id: secondRun.id,
          audit_event: { ...input.audit_event, target_id: secondRun.id },
        }
        const [{ result: sameDigest }, { result: concurrentReplay }] =
          await Promise.all([
            confirmCatalogImportWorkflow(container).run({
              input: secondInput,
            }),
            confirmCatalogImportWorkflow(container).run({
              input: {
                ...secondInput,
                actor_id: "user_concurrent",
              },
            }),
          ])
        expect(sameDigest).toMatchObject({
          runId: secondRun.id,
          createdCount: 0,
          updatedCount: 0,
          unchangedCount: 3,
        })
        expect(concurrentReplay).toEqual(sameDigest)
        expect(
          await operationsService.listAuditEvents({ import_run_id: secondRun.id }),
        ).toHaveLength(1)
        expect(
          await productService.listProductVariants({
            sku: ["CONFIRM-NEW", "CONFIRM-CHANGED", "CONFIRM-UNCHANGED"],
          }),
        ).toHaveLength(3)
        expect(await inventoryService.listInventoryLevels()).toHaveLength(4)
      })

      it("rolls commerce and run state back when audit recording fails", async () => {
        const container = getContainer()
        const fulfillmentService = container.resolve(Modules.FULFILLMENT) as any
        const stockLocationService = container.resolve(Modules.STOCK_LOCATION) as any
        const productService = container.resolve(Modules.PRODUCT) as any
        const importService = container.resolve<CatalogImportModuleService>(
          CATALOG_IMPORT_MODULE,
        )
        const pricingService = container.resolve<CatalogPricingModuleService>(
          CATALOG_PRICING_MODULE,
        )
        const operationsService = container.resolve<OperationsModuleService>(
          OPERATIONS_MODULE,
        )
        await fulfillmentService.createShippingProfiles({
          name: "Rollback profile",
          type: "default",
        })
        await stockLocationService.createStockLocations({ name: "Rollback stock" })
        const run = await importService.createPreviewSnapshot({
          adapterId: "synthetic-v1",
          previewVersion: 1,
          digestSha256: "d".repeat(64),
          byteCount: 128,
          sourceFileName: "rollback.csv",
          sourceMediaType: "text/csv",
          createdBy: "user_previewer",
          summary: {
            totalRows: 1,
            newCount: 1,
            changedCount: 0,
            unchangedCount: 0,
            warningCount: 0,
            rejectedCount: 0,
            warnings: [],
          },
          rows: [row(2, "CONFIRM-ROLLBACK", "Rollback", 100_000, 1, "new")],
        })
        await operationsService.recordAuditEvent({
          actor_id: "user_conflict",
          action: "catalog.import.confirm",
          target_type: "import_run",
          target_id: run.id,
          occurred_at: new Date("2026-09-12T01:59:00.000Z"),
          import_run_id: run.id,
          digest_sha256: "d".repeat(64),
          before_identifiers: { status: "preview" },
          after_identifiers: { status: "conflicting-fixture" },
          idempotency_key: `catalog.import.confirm:${run.id}`,
        })
        const failed = await confirmCatalogImportWorkflow(container).run({
          throwOnError: false,
          input: {
            run_id: run.id,
            digest_sha256: "d".repeat(64),
            preview_version: 1,
            actor_id: "user_confirmer",
            occurred_at: new Date("2026-09-12T02:00:00.000Z"),
            audit_event: {
              action: "catalog.import.confirm",
              target_type: "import_run",
              target_id: run.id,
            },
          },
        })
        expect(failed.errors).toHaveLength(1)
        expect(
          await productService.listProductVariants({ sku: "CONFIRM-ROLLBACK" }),
        ).toEqual([])
        expect(await importService.retrieveImportRun(run.id)).toMatchObject({
          status: "preview",
          confirmed_by: null,
          confirmed_at: null,
        })
        expect(
          await pricingService.listVariantPriceSources({
            stable_sku: "CONFIRM-ROLLBACK",
          }),
        ).toEqual([])
        expect(
          await operationsService.listAuditEvents({ import_run_id: run.id }),
        ).toHaveLength(1)
      })
    })
  },
})

jest.setTimeout(300_000)
