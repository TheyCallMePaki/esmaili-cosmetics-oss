import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { createMedusaCurrentCatalogReader } from "../../../lib/catalog-import/current-catalog"
import { createCatalogImportPreview } from "../../../lib/catalog-import/preview"
import { syntheticCatalogImportAdapter } from "../../../lib/catalog-import/synthetic-adapter"
import { CATALOG_IMPORT_MODULE } from "../../../modules/catalog-import"
import type CatalogImportModuleService from "../../../modules/catalog-import/service"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const service = req.scope.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
  const [imports, count] = await service.listAndCountImportRuns(
    {},
    { order: { created_at: "DESC" }, take: 50 },
  )
  res.json({ imports, count })
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const file = req.file
  const adapterId = (req.body as { adapter_id?: unknown })?.adapter_id
  const actorId = req.auth_context?.actor_id
  if (adapterId !== syntheticCatalogImportAdapter.id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog import adapter must be explicitly labelled synthetic-v1",
    )
  }
  if (!file) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog import requires one multipart file",
    )
  }
  if (!actorId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Catalog import requires an authenticated actor",
    )
  }

  const service = req.scope.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
  const preview = await createCatalogImportPreview({
    adapter: syntheticCatalogImportAdapter,
    bytes: file.buffer,
    fileName: file.originalname,
    mediaType: file.mimetype,
    createdBy: actorId,
    currentCatalogReader: createMedusaCurrentCatalogReader(req.scope),
    persistence: {
      // The route only persists an immutable preview journal; commerce writes stay in workflows.
      // eslint-disable-next-line @medusajs/no-service-mutations-in-api-route
      createPreviewSnapshot: (snapshot) => service.createPreviewSnapshot(snapshot),
    },
  })
  res.status(201).json({ import: preview })
}
