import type { MedusaResponse } from "@medusajs/framework/http"
import { sendCatalogTaxonomy, type CatalogRequest } from "../request"

export const GET = (req: CatalogRequest, res: MedusaResponse) =>
  sendCatalogTaxonomy(req, res, "categories")
