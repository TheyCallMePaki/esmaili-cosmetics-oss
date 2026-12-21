import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { CatalogFilterInput } from "@esmaili/catalog-domain"
import {
  getPublicCatalogProduct,
  getPublicCatalogRelated,
  listEmptyPublicMerchandising,
  listPublicCatalog,
  listPublicCatalogTaxonomy,
  type CatalogTaxonomyKind,
} from "../../../lib/catalog/public-query"

export type CatalogRequest = MedusaStoreRequest & {
  catalogFilters?: CatalogFilterInput
}

export const requireCatalogRequestContext = (req: CatalogRequest) => {
  const salesChannelIds = req.publishable_key_context?.sales_channel_ids ?? []
  if (!salesChannelIds.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Publishable key needs to have a sales channel configured",
    )
  }
  if (!req.catalogFilters) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Catalog query was not validated",
    )
  }
  return { salesChannelIds, filters: req.catalogFilters }
}

export const sendCatalogListing = async (
  req: CatalogRequest,
  res: MedusaResponse,
) => {
  const { salesChannelIds, filters } = requireCatalogRequestContext(req)
  res.json(await listPublicCatalog(req.scope, salesChannelIds, filters))
}

export const sendCatalogTaxonomy = async (
  req: CatalogRequest,
  res: MedusaResponse,
  kind: CatalogTaxonomyKind,
) => {
  const { salesChannelIds } = requireCatalogRequestContext(req)
  res.json({
    [kind]: await listPublicCatalogTaxonomy(req.scope, salesChannelIds, kind),
  })
}

export const sendEmptyCatalogListing = (
  req: CatalogRequest,
  res: MedusaResponse,
) => {
  const { filters } = requireCatalogRequestContext(req)
  res.json(listEmptyPublicMerchandising(filters))
}

export const sendCatalogProductDetail = async (
  req: CatalogRequest,
  res: MedusaResponse,
) => {
  const { salesChannelIds } = requireCatalogRequestContext(req)
  res.json({
    product: await getPublicCatalogProduct(
      req.scope,
      salesChannelIds,
      req.params.handle,
    ),
  })
}

export const sendCatalogRelated = async (
  req: CatalogRequest,
  res: MedusaResponse,
) => {
  const { salesChannelIds } = requireCatalogRequestContext(req)
  res.json({
    related: await getPublicCatalogRelated(
      req.scope,
      salesChannelIds,
      req.params.handle,
    ),
  })
}
