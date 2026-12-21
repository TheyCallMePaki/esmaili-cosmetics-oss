import type { MedusaResponse } from "@medusajs/framework/http"
import { sendCatalogRelated, type CatalogRequest } from "../../../request"

export const GET = (req: CatalogRequest, res: MedusaResponse) =>
  sendCatalogRelated(req, res)
