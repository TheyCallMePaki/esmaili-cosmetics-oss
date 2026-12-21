import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { PRODUCT_REVIEW_MODULE } from "../../../../modules/product-review"
import type ProductReviewModuleService from "../../../../modules/product-review/service"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const service =
    req.scope.resolve<ProductReviewModuleService>(PRODUCT_REVIEW_MODULE)
  const review = await service.retrieveProductReview(req.params.id, {
    relations: ["replies"],
  })
  res.json({ review })
}
