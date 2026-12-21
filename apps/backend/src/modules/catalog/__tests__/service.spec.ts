import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { CATALOG_MODULE } from ".."
import { CatalogAlias } from "../models/catalog-alias"
import { CatalogSearchDocument } from "../models/catalog-search-document"
import { Brand } from "../models/brand"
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

moduleIntegrationTestRunner<CatalogModuleService>({
  moduleName: CATALOG_MODULE,
  moduleModels,
  resolve: "./src/modules/catalog",
  testSuite: ({ service }) => {
    describe("CatalogModuleService", () => {
      it("persists a typed product profile graph without duplicating Medusa commerce data", async () => {
        const brand = await service.createBrands({
          name: "آردن",
          handle: "ardene",
          rank: 10,
          is_active: true,
        })
        const concern = await service.createConcerns({
          name: "حساسیت",
          handle: "sensitivity",
          rank: 20,
          is_active: true,
        })
        const profile = await service.createProductProfiles({
          brand_id: brand.id,
          factual_review_state: "source_recorded",
          is_featured: false,
        })

        await service.createProductConcerns({
          product_profile_id: profile.id,
          concern_id: concern.id,
          rank: 0,
        })
        await service.createProductAttributes({
          product_profile_id: profile.id,
          code: "skin_type",
          value: "sensitive",
          label: "نوع پوست",
          display_value: "حساس",
          is_filterable: true,
          rank: 0,
        })

        const stored = await service.retrieveProductProfile(profile.id, {
          relations: ["brand", "product_concerns.concern", "attributes"],
        })

        expect(stored.brand).toMatchObject({ id: brand.id, handle: "ardene" })
        expect(stored.product_concerns).toHaveLength(1)
        expect(stored.product_concerns[0].concern).toMatchObject({ id: concern.id })
        expect(stored.attributes).toEqual([
          expect.objectContaining({
            code: "skin_type",
            value: "sensitive",
            display_value: "حساس",
          }),
        ])
        expect(stored).not.toHaveProperty("price")
        expect(stored).not.toHaveProperty("stock")

        const updatedBrand = await service.updateBrands({
          id: brand.id,
          rank: 11,
        })
        expect(updatedBrand.rank).toBe(11)
        expect(await service.listBrands({ id: brand.id })).toEqual([
          expect.objectContaining({ id: brand.id, rank: 11 }),
        ])
      })

      it("enforces stable handles and normalized reviewed aliases", async () => {
        const brand = await service.createBrands({
          name: "لافارر",
          handle: "lafarrerr",
          rank: 0,
          is_active: true,
        })

        await expect(
          service.createBrands({
            name: "نام تکراری",
            handle: "lafarrerr",
            rank: 1,
            is_active: true,
          }),
        ).rejects.toThrow()

        const alias = await service.createReviewedAlias({
          target_type: "brand",
          target_id: brand.id,
          value: "  La Farrerr  ",
          reviewed_by: "user_test",
          reviewed_at: new Date("2026-09-10T08:00:00.000Z"),
        })

        expect(alias.normalized_value).toBe("la farrerr")
        await expect(
          service.createReviewedAlias({
            target_type: "brand",
            target_id: brand.id,
            value: "la   farrerr",
            reviewed_by: "user_test",
            reviewed_at: new Date("2026-09-10T08:00:00.000Z"),
          }),
        ).rejects.toThrow()
      })

      it("soft-deletes a profile and its private child records", async () => {
        const brand = await service.createBrands({
          name: "سینره",
          handle: "cinere",
          rank: 0,
          is_active: true,
        })
        const concern = await service.createConcerns({
          name: "خشکی",
          handle: "dryness",
          rank: 0,
          is_active: true,
        })
        const profile = await service.createProductProfiles({
          brand_id: brand.id,
          factual_review_state: "draft",
          is_featured: false,
        })
        await service.createProductConcerns({
          product_profile_id: profile.id,
          concern_id: concern.id,
          rank: 0,
        })
        await service.createProductAttributes({
          product_profile_id: profile.id,
          code: "texture",
          value: "gel",
          label: "بافت",
          display_value: "ژل",
          is_filterable: true,
          rank: 0,
        })

        await service.softDeleteProductProfiles([profile.id])

        expect(await service.listProductProfiles({ id: profile.id })).toEqual([])
        expect(await service.listProductConcerns({ product_profile_id: profile.id })).toEqual([])
        expect(await service.listProductAttributes({ product_profile_id: profile.id })).toEqual([])
      })
    })
  },
})

jest.setTimeout(300_000)
