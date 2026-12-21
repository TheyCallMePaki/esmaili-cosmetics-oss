import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_MODULE } from "../../modules/catalog"
import type CatalogModuleService from "../../modules/catalog/service"

export type CreateReviewedCatalogAliasInput = {
  target_type: "product" | "brand" | "category" | "concern"
  target_id: string
  value: string
  reviewed_by: string
  reviewed_at: Date
}

const entityByTarget = {
  product: "product",
  brand: "brand",
  category: "product_category",
  concern: "concern",
} as const

const validateCatalogAliasTargetStep = createStep(
  "validate-catalog-alias-target",
  async (input: CreateReviewedCatalogAliasInput, { container }) => {
    const productService = container.resolve(Modules.PRODUCT)
    const catalogService =
      container.resolve<CatalogModuleService>(CATALOG_MODULE)

    try {
      const target = entityByTarget[input.target_type]

      if (target === "product") {
        await productService.retrieveProduct(input.target_id)
      } else if (target === "product_category") {
        await productService.retrieveProductCategory(input.target_id)
      } else if (target === "brand") {
        await catalogService.retrieveBrand(input.target_id)
      } else {
        await catalogService.retrieveConcern(input.target_id)
      }
    } catch (error) {
      if (
        !MedusaError.isMedusaError(error) ||
        error.type !== MedusaError.Types.NOT_FOUND
      ) {
        throw error
      }

      return StepResponse.permanentFailure(
        "Catalog alias target does not exist",
      )
    }

    return new StepResponse(input)
  },
)

const createReviewedCatalogAliasStep = createStep(
  "create-reviewed-catalog-alias",
  async (input: CreateReviewedCatalogAliasInput, { container }) => {
    const catalogService =
      container.resolve<CatalogModuleService>(CATALOG_MODULE)
    const alias = await catalogService.createReviewedAlias(input)

    return new StepResponse(alias)
  },
)

export const createReviewedCatalogAliasWorkflow = createWorkflow(
  "create-reviewed-catalog-alias",
  (input: CreateReviewedCatalogAliasInput) => {
    const validatedInput = validateCatalogAliasTargetStep(input)
    const alias = createReviewedCatalogAliasStep(validatedInput)

    return new WorkflowResponse(alias)
  },
)
