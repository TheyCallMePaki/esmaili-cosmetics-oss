import type { MedusaResponse } from "@medusajs/framework/http"
import {
  sendCatalogProductDetail,
  type CatalogRequest,
} from "../../request"

export const GET = (req: CatalogRequest, res: MedusaResponse) =>
  sendCatalogProductDetail(req, res)
