import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  selectRelatedProducts,
  type RelatedProductCandidate,
  type RelatedProductSelection,
} from "./related-products"

type InventoryLevelRecord = {
  stocked_quantity?: number | string | null
  reserved_quantity?: number | string | null
}

type ProductRecord = {
  id: string
  status: string
  product_profile?: {
    is_featured?: boolean
    brand?: { id: string } | null
    product_concerns?: Array<{
      concern_id?: string
      concern?: { id: string } | null
    }>
  } | null
  variants?: Array<{
    manage_inventory?: boolean
    allow_backorder?: boolean
    inventory_items?: Array<{
      inventory?: {
        location_levels?: InventoryLevelRecord[]
      } | null
    }>
  }>
}

export type RelatedProductQueryCandidate = RelatedProductCandidate &
  Readonly<{ product: ProductRecord }>

const availableQuantity = (level: InventoryLevelRecord) =>
  Number(level.stocked_quantity ?? 0) - Number(level.reserved_quantity ?? 0)

export const isRelatedProductAvailable = (product: ProductRecord) =>
  Boolean(
    product.variants?.some((variant) => {
      if (!variant.manage_inventory || variant.allow_backorder) return true
      return variant.inventory_items?.some((link) =>
        link.inventory?.location_levels?.some(
          (level) => availableQuantity(level) > 0,
        ),
      )
    }),
  )

const toCandidate = (product: ProductRecord): RelatedProductQueryCandidate => {
  const profile = product.product_profile
  return {
    id: product.id,
    brandId: profile?.brand?.id ?? null,
    purposeIds: (profile?.product_concerns ?? []).flatMap((item) => {
      const id = item.concern_id ?? item.concern?.id
      return id ? [id] : []
    }),
    isPublished: product.status === "published",
    isAvailable: isRelatedProductAvailable(product),
    rank: profile?.is_featured ? 0 : 1,
    product,
  }
}

export type RelatedProductsQueryAdapter = {
  selectForProduct: (
    productId: string,
    salesChannelIds: readonly string[],
  ) => Promise<RelatedProductSelection<RelatedProductQueryCandidate>>
}

export const createMedusaRelatedProductsQueryAdapter = (
  container: MedusaContainer,
): RelatedProductsQueryAdapter => ({
  selectForProduct: async (productId, salesChannelIds) => {
    if (!salesChannelIds.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "At least one sales channel is required",
      )
    }
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product",
      fields: [
        "id",
        "status",
        "product_profile.is_featured",
        "product_profile.brand.id",
        "product_profile.product_concerns.concern_id",
        "variants.manage_inventory",
        "variants.allow_backorder",
        "variants.inventory_items.inventory.location_levels.stocked_quantity",
        "variants.inventory_items.inventory.location_levels.reserved_quantity",
      ],
      filters: {
        status: "published",
        sales_channels: { id: [...salesChannelIds] },
      } as any,
      pagination: { take: 1_000 },
    })
    const products = data as ProductRecord[]
    const current = products.find((product) => product.id === productId)
    if (!current) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product not found")
    }
    const currentCandidate = toCandidate(current)
    return selectRelatedProducts({
      currentProductId: current.id,
      currentBrandId: currentCandidate.brandId,
      currentPurposeIds: currentCandidate.purposeIds,
      candidates: products.map(toCandidate),
    })
  },
})
