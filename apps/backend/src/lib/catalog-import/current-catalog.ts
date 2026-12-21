import { normalizeSku } from "@esmaili/catalog-domain"
import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { CATALOG_PRICING_MODULE } from "../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../modules/catalog-pricing/service"
import type { CurrentCatalogReader } from "./preview"

export const createMedusaCurrentCatalogReader = (
  container: MedusaContainer,
): CurrentCatalogReader => ({
  listCurrentCatalog: async () => {
    const pricingService =
      container.resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    const productService = container.resolve(Modules.PRODUCT) as any
    const inventoryService = container.resolve(Modules.INVENTORY) as any
    const stockLocationService = container.resolve(Modules.STOCK_LOCATION) as any
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const sources = await pricingService.listVariantPriceSources()
    if (!sources.length) return []

    const variants = await productService.listProductVariants(
      { id: sources.map((source: any) => source.product_variant_id) },
      { relations: ["product"] },
    )
    const variantById = new Map(variants.map((variant: any) => [variant.id, variant]))
    const { data: links } = await query.graph({
      entity: "product_variant_inventory_item",
      fields: ["variant_id", "inventory_item_id"],
      filters: { variant_id: variants.map((variant: any) => variant.id) },
    })
    const linksByVariant = new Map<string, any[]>()
    for (const link of links) {
      const values = linksByVariant.get(link.variant_id) ?? []
      values.push(link)
      linksByVariant.set(link.variant_id, values)
    }
    const locations = await stockLocationService.listStockLocations(
      {},
      { order: { created_at: "ASC" }, take: 1 },
    )
    const locationId = locations[0]?.id
    const inventoryItemIds = links.map((link: any) => link.inventory_item_id)
    const levels = locationId
      ? await inventoryService.listInventoryLevels({
          inventory_item_id: inventoryItemIds,
          location_id: locationId,
        })
      : []
    const levelByItem = new Map(
      levels.map((level: any) => [level.inventory_item_id, level]),
    )

    return sources.map((source: any) => {
      const variant = variantById.get(source.product_variant_id) as any
      const variantLinks = linksByVariant.get(source.product_variant_id) ?? []
      if (!variant?.product || variantLinks.length !== 1) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          `Managed import SKU ${source.stable_sku} has incomplete commerce links`,
        )
      }
      const level = levelByItem.get(variantLinks[0].inventory_item_id) as any
      return {
        stableSku: normalizeSku(source.stable_sku),
        title: variant.product.title,
        importedValueToman: Number(source.imported_value_toman),
        stock: level ? Number(level.stocked_quantity) : 0,
      }
    })
  },
})
