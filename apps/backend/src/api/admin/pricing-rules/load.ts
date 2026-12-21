import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  pricingOverrideTargetIds,
  toOperatorPricingRule,
} from "../../../lib/catalog-pricing/operator-pricing"
import { CATALOG_PRICING_MODULE } from "../../../modules/catalog-pricing"
import type CatalogPricingModuleService from "../../../modules/catalog-pricing/service"

type PricingRuleRecord = Parameters<typeof toOperatorPricingRule>[0]

// Names the products and categories that overrides point at, so the operator
// reads «کرم آبرسان» instead of an ID.
export const toOperatorPricingRules = async (
  scope: MedusaContainer,
  rules: PricingRuleRecord[],
) => {
  const productService = scope.resolve(Modules.PRODUCT)
  const { productIds, categoryIds } = pricingOverrideTargetIds(rules)
  const titles = new Map<string, string>()
  if (productIds.length) {
    const products = await productService.listProducts(
      { id: productIds },
      { select: ["id", "title"] },
    )
    for (const product of products) titles.set(product.id, product.title)
  }
  if (categoryIds.length) {
    const categories = await productService.listProductCategories(
      { id: categoryIds },
      { select: ["id", "name"] },
    )
    for (const category of categories) titles.set(category.id, category.name)
  }
  return rules.map((rule) => toOperatorPricingRule(rule, titles))
}

export const loadOperatorPricingRule = async (
  scope: MedusaContainer,
  id: string,
) => {
  const rule = await scope
    .resolve<CatalogPricingModuleService>(CATALOG_PRICING_MODULE)
    .retrievePricingRuleVersion(id, { relations: ["overrides"] })
  const [pricingRule] = await toOperatorPricingRules(scope, [rule as any])
  return pricingRule
}
