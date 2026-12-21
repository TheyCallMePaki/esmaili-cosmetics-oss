import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createRejectedRowsCsv } from "../../../../../lib/catalog-import/rejection-report"
import { CATALOG_IMPORT_MODULE } from "../../../../../modules/catalog-import"
import type CatalogImportModuleService from "../../../../../modules/catalog-import/service"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const service = req.scope.resolve<CatalogImportModuleService>(CATALOG_IMPORT_MODULE)
  await service.retrieveImportRun(req.params.id)
  const rows = await service.listImportRows({
    import_run_id: req.params.id,
    state: "rejected",
  })
  const report = createRejectedRowsCsv(rows as any)
  res.setHeader("Content-Type", "text/csv; charset=utf-8")
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="catalog-import-${req.params.id}-rejections.csv"`,
  )
  res.send(report)
}
