import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createFilesystemMediaStorageFromEnvironment } from "../../../../../lib/catalog-media/filesystem-storage"
import { createPublicMediaHandler } from "../../../../../lib/catalog-media/public-delivery"
import { CATALOG_MEDIA_MODULE } from "../../../../../modules/catalog-media"
import type CatalogMediaModuleService from "../../../../../modules/catalog-media/service"

// Development-only delivery of approved catalog derivatives at the backend-root
// `catalog-media/...` URLs the public DTOs already carry. See public-delivery.ts.
export const GET = (req: MedusaRequest, res: MedusaResponse) => {
  const media = req.scope.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
  return createPublicMediaHandler({
    environment: process.env,
    findApprovedDerivative: (storageKey) => media.findApprovedPublicDerivative(storageKey),
    read: (storageKey) => createFilesystemMediaStorageFromEnvironment().read(storageKey),
  })(req as { params: Record<string, string | undefined> }, res)
}
