import type { MedusaResponse } from "@medusajs/framework/http"
import { sendCatalogListing, type CatalogRequest } from "../request"

export const GET = (req: CatalogRequest, res: MedusaResponse) => {
  req.catalogFilters = { ...req.catalogFilters, sort: "newest" }
  return sendCatalogListing(req, res)
}
