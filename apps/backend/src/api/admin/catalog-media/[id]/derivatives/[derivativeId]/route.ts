import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createAdminPreviewHandler } from "../../../../../../lib/catalog-media/admin-preview"
import { createFilesystemMediaStorageFromEnvironment } from "../../../../../../lib/catalog-media/filesystem-storage"
import { CATALOG_MEDIA_MODULE } from "../../../../../../modules/catalog-media"
import type CatalogMediaModuleService from "../../../../../../modules/catalog-media/service"

// Operator-only derivative preview for review. See admin-preview.ts.
export const GET = (req: MedusaRequest, res: MedusaResponse) => {
  const media = req.scope.resolve<CatalogMediaModuleService>(CATALOG_MEDIA_MODULE)
  return createAdminPreviewHandler({
    retrieveAsset: (id) =>
      media
        .retrieveMediaAsset(id, { relations: ["derivatives"] })
        .catch(() => null) as any,
    read: (storageKey) => createFilesystemMediaStorageFromEnvironment().read(storageKey),
  })(req as { params: Record<string, string | undefined> }, res)
}
