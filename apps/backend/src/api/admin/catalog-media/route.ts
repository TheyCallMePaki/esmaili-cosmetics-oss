import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { toOperatorMedia } from "../../../lib/catalog-media/operator-media"
import { CATALOG_MEDIA_MODULE } from "../../../modules/catalog-media"
import type CatalogMediaModuleService from "../../../modules/catalog-media/service"
import { processMediaWorkflow } from "../../../workflows/catalog-media/process-media"
import {
  parseMediaListQuery,
  parseProcessMediaMetadata,
  requireCatalogMediaActor,
} from "./validation"

// Operator list: one state at a time, oldest first, with product titles so a
// reviewer knows what each image shows. Storage keys never leave the server.
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { state, limit, offset } = parseMediaListQuery(req.query)
  const service = req.scope.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
  const [assets, count] = await service.listAndCountMediaAssets(
    { state },
    {
      relations: ["derivatives"],
      order: { created_at: "ASC", id: "ASC" },
      take: limit,
      skip: offset,
    },
  )
  const productIds = [...new Set(assets.map((asset: any) => asset.product_id))]
  const products = productIds.length
    ? await req.scope
        .resolve(Modules.PRODUCT)
        .listProducts({ id: productIds }, { select: ["id", "title"] })
    : []
  const productsById = new Map(products.map((product) => [product.id, product]))
  res.json({
    media: assets.map((asset: any) =>
      toOperatorMedia(asset, productsById.get(asset.product_id) ?? null),
    ),
    count,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  if (!req.file) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog media requires one multipart image file",
    )
  }
  const actorId = requireCatalogMediaActor(req.auth_context?.actor_id)
  const metadata = parseProcessMediaMetadata(
    (req.body as { metadata?: unknown })?.metadata,
  )
  const { result } = await processMediaWorkflow(req.scope).run({
    input: {
      ...metadata,
      source_bytes_base64: req.file.buffer.toString("base64"),
      actor_id: actorId,
      occurred_at: new Date(),
      audit_event: {
        action: "catalog.media.process",
        target_type: "product",
        target_id: metadata.product_id,
      },
    },
  })
  res.status(201).json({ media: result })
}
