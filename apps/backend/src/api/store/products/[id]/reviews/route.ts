import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { PRODUCT_REVIEW_MODULE } from "../../../../../modules/product-review"
import type ProductReviewModuleService from "../../../../../modules/product-review/service"

export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const reviewService =
    req.scope.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const salesChannelIds =
    req.publishable_key_context?.sales_channel_ids ?? []
  if (!salesChannelIds.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Publishable key needs to have a sales channel configured",
    )
  }

  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "product_reviews.id"],
    filters: {
      id: req.params.id,
      status: "published",
      sales_channels: { id: salesChannelIds },
    } as any,
  })
  const product = data[0] as any
  if (!product) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product not found")
  }

  const reviewIds = (product.product_reviews ?? []).map(
    (review: any) => review.id,
  )
  const reviews = await reviewService.listApprovedPublicReviews(reviewIds)

  res.json({ reviews })
}
