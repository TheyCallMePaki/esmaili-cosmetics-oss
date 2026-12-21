import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { deleteProductsWorkflow } from "@medusajs/medusa/core-flows"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { CATALOG_MODULE } from "../../src/modules/catalog"
import type CatalogModuleService from "../../src/modules/catalog/service"
import { createReviewedCatalogAliasWorkflow } from "../../src/workflows/catalog/create-reviewed-alias"

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("catalog product profile link", () => {
      it("queries a Medusa product with its private profile and removes an orphaned profile", async () => {
        const container = getContainer()
        const productService = container.resolve(Modules.PRODUCT)
        const catalogService = container.resolve<CatalogModuleService>(CATALOG_MODULE)
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        const query = container.resolve(ContainerRegistrationKeys.QUERY)

        const product = await productService.createProducts({
          title: "Catalog link test product",
          handle: "catalog-link-test-product",
          status: "draft",
        })
        const brand = await catalogService.createBrands({
          name: "برند تست",
          handle: "catalog-link-test-brand",
          rank: 0,
          is_active: true,
        })
        const profile = await catalogService.createProductProfiles({
          brand_id: brand.id,
          factual_review_state: "reviewed",
          is_featured: true,
        })

        const { result: productAlias } = await createReviewedCatalogAliasWorkflow(
          container,
        ).run({
          input: {
            target_type: "product",
            target_id: product.id,
            value: "  Link Test  ",
            reviewed_by: "user_integration",
            reviewed_at: new Date("2026-09-10T08:00:00.000Z"),
          },
        })
        expect(productAlias.normalized_value).toBe("link test")

        const missingCategoryRun = await createReviewedCatalogAliasWorkflow(
          container,
        ).run({
          throwOnError: false,
          input: {
            target_type: "category",
            target_id: "pcat_missing",
            value: "Missing category alias",
            reviewed_by: "user_integration",
            reviewed_at: new Date("2026-09-10T08:00:00.000Z"),
          },
        })
        expect(missingCategoryRun.result).toBeUndefined()
        expect(missingCategoryRun.errors).toEqual([
          expect.objectContaining({
            error: expect.objectContaining({
              message: "Catalog alias target does not exist",
            }),
          }),
        ])
        const { data: missingCategoryAliases } = await query.graph({
          entity: "catalog_alias",
          fields: ["id"],
          filters: {
            target_type: "category",
            target_id: "pcat_missing",
          },
        })
        expect(missingCategoryAliases).toEqual([])

        await link.create({
          [CATALOG_MODULE]: {
            product_profile_id: profile.id,
          },
          [Modules.PRODUCT]: {
            product_id: product.id,
          },
        })

        const { data } = await query.graph({
          entity: "product",
          fields: [
            "id",
            "title",
            "product_profile.id",
            "product_profile.factual_review_state",
            "product_profile.brand.id",
            "product_profile.brand.handle",
          ],
          filters: { id: product.id },
        })

        expect(data).toEqual([
          expect.objectContaining({
            id: product.id,
            product_profile: expect.objectContaining({
              id: profile.id,
              factual_review_state: "reviewed",
              brand: expect.objectContaining({
                id: brand.id,
                handle: "catalog-link-test-brand",
              }),
            }),
          }),
        ])

        const secondProfile = await catalogService.createProductProfiles({
          brand_id: brand.id,
          factual_review_state: "draft",
          is_featured: false,
        })
        await expect(
          link.create({
            [CATALOG_MODULE]: {
              product_profile_id: secondProfile.id,
            },
            [Modules.PRODUCT]: {
              product_id: product.id,
            },
          }),
        ).rejects.toThrow()

        await deleteProductsWorkflow(container).run({
          input: { ids: [product.id] },
        })

        expect(await catalogService.listProductProfiles({ id: profile.id })).toEqual([])
      })
    })
  },
})

jest.setTimeout(300_000)
