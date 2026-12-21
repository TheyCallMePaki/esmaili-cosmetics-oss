import type { MedusaResponse } from "@medusajs/framework/http"
import { sendEmptyCatalogListing, type CatalogRequest } from "../request"

export const GET = (req: CatalogRequest, res: MedusaResponse) =>
  sendEmptyCatalogListing(req, res)
