import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { toOperatorPricingPreview } from "../../../../../lib/catalog-pricing/operator-pricing"
import { previewRepricingWorkflow } from "../../../../../workflows/catalog-pricing/preview-repricing"
import { parsePricingPreviewQuery } from "../../validation"

// Read-only: old and new Toman prices for every priced variant, bound to the
// rule revision the operator is looking at.
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { expected_revision } = parsePricingPreviewQuery(req.query)
  const { result: preview } = await previewRepricingWorkflow(req.scope).run({
    input: { rule_version_id: req.params.id, expected_revision },
  })
  const productService = req.scope.resolve(Modules.PRODUCT)
  const productIds = [...new Set(preview.lines.map((line) => line.productId))]
  const variantIds = preview.lines.map((line) => line.productVariantId)
  const [products, variants] = productIds.length
    ? await Promise.all([
        productService.listProducts({ id: productIds }, { select: ["id", "title"] }),
        productService.listProductVariants(
          { id: variantIds },
          { select: ["id", "title"] },
        ),
      ])
    : [[], []]
  res.json({
    preview: toOperatorPricingPreview(
      preview,
      new Map(products.map((product) => [product.id, product.title])),
      new Map(
        variants.flatMap((variant) =>
          variant.title ? [[variant.id, variant.title] as const] : [],
        ),
      ),
    ),
  })
}
