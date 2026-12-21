import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { MedusaError } from "@medusajs/framework/utils"
import { CATALOG_MODULE } from ".."
import { Brand } from "../models/brand"
import { CatalogAlias } from "../models/catalog-alias"
import { CatalogSearchDocument } from "../models/catalog-search-document"
import { Concern } from "../models/concern"
import { ProductAttribute } from "../models/product-attribute"
import { ProductConcern } from "../models/product-concern"
import { ProductProfile } from "../models/product-profile"
import CatalogModuleService from "../service"

const moduleModels = [
  Brand,
  Concern,
  ProductProfile,
  ProductConcern,
  ProductAttribute,
  CatalogAlias,
  CatalogSearchDocument,
]

const record = (overrides: Record<string, unknown> = {}) => ({
  product_id: "prod_search_a",
  normalized_title: "کرم مرطوب کننده",
  normalized_brand: "لافارر",
  normalized_categories: ["مراقبت پوست"],
  normalized_concerns: ["خشکی"],
  primary_tokens: ["خشکی", "کرم", "کننده", "لافارر", "مرطوب"],
  reviewed_aliases: ["lafarrerr moisturizer"],
  source_digest:
    "1111111111111111111111111111111111111111111111111111111111111111",
  published_at: new Date("2026-09-15T09:00:00.000Z"),
  ...overrides,
})

moduleIntegrationTestRunner<CatalogModuleService>({
  moduleName: CATALOG_MODULE,
  moduleModels,
  resolve: "./src/modules/catalog",
  testSuite: ({ service, MikroOrmWrapper }) => {
    describe("CatalogSearchDocument", () => {
      it("upserts one normalized document idempotently and updates only on a new digest", async () => {
        const created = await service.upsertSearchDocument(record())
        const replayed = await service.upsertSearchDocument(record())
        const updated = await service.upsertSearchDocument(
          record({
            reviewed_aliases: ["lafarrerr moisturizer", "lafarer cream"],
            source_digest:
              "2222222222222222222222222222222222222222222222222222222222222222",
          }),
        )

        expect(created.changed).toBe(true)
        expect(replayed).toMatchObject({
          changed: false,
          document: { id: created.document.id },
        })
        expect(updated).toMatchObject({
          changed: true,
          document: {
            id: created.document.id,
            reviewed_aliases: ["lafarrerr moisturizer", "lafarer cream"],
          },
        })
        expect(
          await service.listCatalogSearchDocuments({
            product_id: "prod_search_a",
          }),
        ).toHaveLength(1)
      })

      it("rejects unnormalized content and bypass mutations", async () => {
        await expect(
          service.upsertSearchDocument(
            record({ normalized_title: "  كرم مرطوب كننده  " }),
          ),
        ).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })

        await expect(
          service.createCatalogSearchDocuments(record()),
        ).rejects.toMatchObject({ type: MedusaError.Types.NOT_ALLOWED })
      })

      it("removes the public document idempotently when a product is no longer public", async () => {
        await service.upsertSearchDocument(record())

        expect(await service.removeSearchDocument("prod_search_a")).toBe(true)
        expect(await service.removeSearchDocument("prod_search_a")).toBe(false)
        expect(
          await service.listCatalogSearchDocuments({
            product_id: "prod_search_a",
          }),
        ).toEqual([])
      })

      it("keeps the bound 200-product search-document query plan bounded", async () => {
        const manager = MikroOrmWrapper.getManager()
        await manager.execute(`
          insert into "catalog_search_document" (
            "id", "product_id", "normalized_title", "normalized_brand",
            "normalized_categories", "normalized_concerns", "primary_tokens",
            "reviewed_aliases", "source_digest", "published_at"
          )
          select
            'catsearch_plan_' || n,
            'prod_plan_' || lpad(n::text, 3, '0'),
            'کرم ' || n,
            'برند',
            '[]'::jsonb,
            '[]'::jsonb,
            jsonb_build_array('کرم', n::text),
            '[]'::jsonb,
            repeat('a', 64),
            '2026-09-16T00:00:00.000Z'::timestamptz
          from generate_series(1, 200) as n
        `)
        const productIds = Array.from(
          { length: 200 },
          (_, index) => `prod_plan_${String(index + 1).padStart(3, "0")}`,
        )
        const rows = await manager.execute(
          `explain (analyze, buffers, format json)
           select "product_id", "primary_tokens", "reviewed_aliases"
           from "catalog_search_document"
           where "deleted_at" is null and "product_id" = any(array[?]::text[])
           limit 1000`,
          [productIds],
        )
        const report = rows[0]["QUERY PLAN"][0]

        expect(report.Plan["Actual Rows"]).toBe(200)
        expect(report.Plan["Total Cost"]).toBeLessThan(1_000)
        expect(report["Execution Time"]).toBeLessThan(1_000)
      })
    })
  },
})

jest.setTimeout(300_000)
