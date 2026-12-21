import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { CATALOG_IMPORT_MODULE } from "../../../../modules/catalog-import"
import type CatalogImportModuleService from "../../../../modules/catalog-import/service"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const service = req.scope.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
  const importRun = await service.retrieveImportRun(req.params.id, {
    relations: ["rows"],
  })
  res.json({ import: importRun })
}
