import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { toOperatorMedia } from "../../../../lib/catalog-media/operator-media"
import { CATALOG_MEDIA_MODULE } from "../../../../modules/catalog-media"
import type CatalogMediaModuleService from "../../../../modules/catalog-media/service"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const service = req.scope.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
  const asset = await service.retrieveMediaAsset(req.params.id, {
    relations: ["derivatives"],
  })
  const [product] = await req.scope
    .resolve(Modules.PRODUCT)
    .listProducts({ id: asset.product_id }, { select: ["id", "title"] })
  res.json({ media: toOperatorMedia(asset as any, product ?? null) })
}
