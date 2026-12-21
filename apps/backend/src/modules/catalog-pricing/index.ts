import { Module } from "@medusajs/framework/utils"
import CatalogPricingModuleService from "./service"

export const CATALOG_PRICING_MODULE = "catalogPricing"

export default Module(CATALOG_PRICING_MODULE, {
  service: CatalogPricingModuleService,
})
