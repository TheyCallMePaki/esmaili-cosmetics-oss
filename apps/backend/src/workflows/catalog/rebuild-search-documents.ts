import { createHash } from "node:crypto"
import { normalizeSearchText } from "@esmaili/catalog-domain"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CATALOG_MODULE } from "../../modules/catalog"
import type CatalogModuleService from "../../modules/catalog/service"

type SearchAlias = Readonly<{
  target_type: "product" | "brand" | "category" | "concern"
  target_id: string
  normalized_value: string
}>

type SearchProduct = Readonly<{
  id: string
  status: string
  title: string
  categories?: readonly Readonly<{ id: string; name: string }>[]
  product_profile?: Readonly<{
    brand?: Readonly<{
      id: string
      name: string
      is_active?: boolean
    }> | null
    product_concerns?: readonly Readonly<{
      concern?: Readonly<{
        id: string
        name: string
        is_active?: boolean
      }> | null
    }>[]
  }> | null
}>

const compare = (left: string, right: string) => left.localeCompare(right, "fa")
const uniqueNormalized = (values: readonly string[]) =>
  [...new Set(values.map(normalizeSearchText).filter(Boolean))].sort(compare)

export const buildCatalogSearchDocumentInput = (input: {
  product: SearchProduct
  aliases: readonly SearchAlias[]
  publishedAt: Date | string
}) => {
  const { product } = input
  const profile = product.product_profile
  const brand = profile?.brand
  if (
    product.status !== "published" ||
    !product.id ||
    !product.title ||
    !brand?.id ||
    !brand.name ||
    brand.is_active === false
  ) {
    return null
  }

  const categories = (product.categories ?? []).filter(
    (category) => category.id && category.name,
  )
  const concerns = (profile?.product_concerns ?? [])
    .map((entry) => entry.concern)
    .filter(
      (concern): concern is NonNullable<typeof concern> =>
        Boolean(concern?.id && concern.name && concern.is_active !== false),
    )
  const targetKeys = new Set([
    `product:${product.id}`,
    `brand:${brand.id}`,
    ...categories.map((category) => `category:${category.id}`),
    ...concerns.map((concern) => `concern:${concern.id}`),
  ])
  const normalizedTitle = normalizeSearchText(product.title)
  const normalizedBrand = normalizeSearchText(brand.name)
  const normalizedCategories = uniqueNormalized(
    categories.map((category) => category.name),
  )
  const normalizedConcerns = uniqueNormalized(
    concerns.map((concern) => concern.name),
  )
  if (!normalizedTitle || !normalizedBrand) return null

  const reviewedAliases = uniqueNormalized(
    input.aliases
      .filter((alias) =>
        targetKeys.has(`${alias.target_type}:${alias.target_id}`),
      )
      .map((alias) => alias.normalized_value),
  )
  const primaryTokens = uniqueNormalized([
    normalizedTitle,
    normalizedBrand,
    ...normalizedCategories,
    ...normalizedConcerns,
  ]).flatMap((value) => value.split(" "))
  const uniquePrimaryTokens = [...new Set(primaryTokens)].sort(compare)
  const digestInput = {
    product_id: product.id,
    normalized_title: normalizedTitle,
    normalized_brand: normalizedBrand,
    normalized_categories: normalizedCategories,
    normalized_concerns: normalizedConcerns,
    primary_tokens: uniquePrimaryTokens,
    reviewed_aliases: reviewedAliases,
  }
  const publishedAt = new Date(input.publishedAt)
  if (Number.isNaN(publishedAt.valueOf())) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Catalog search publication time is invalid",
    )
  }

  return {
    ...digestInput,
    source_digest: createHash("sha256")
      .update(JSON.stringify(digestInput), "utf8")
      .digest("hex"),
    published_at: publishedAt,
  }
}

export type RebuildCatalogSearchDocumentsInput = Readonly<{
  product_ids: readonly string[]
  rebuilt_at: Date | string
}>

const rebuildSearchDocumentsStep = createStep(
  "rebuild-search-documents",
  async (input: RebuildCatalogSearchDocumentsInput, { container }) => {
    const productIds = [...new Set(input.product_ids)]
    if (
      !productIds.length ||
      productIds.length > 1_000 ||
      productIds.some(
        (id) =>
          typeof id !== "string" ||
          !id ||
          id.length > 128 ||
          /[\u0000-\u001f\u007f]/u.test(id),
      )
    ) {
      return StepResponse.permanentFailure(
        "Catalog search rebuild requires 1 to 1000 valid product IDs",
      )
    }
    const rebuiltAt = new Date(input.rebuilt_at)
    if (Number.isNaN(rebuiltAt.valueOf())) {
      return StepResponse.permanentFailure(
        "Catalog search rebuild requires a valid timestamp",
      )
    }

    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const catalogService =
      container.resolve<CatalogModuleService>(CATALOG_MODULE)
    const { data } = await query.graph({
      entity: "product",
      fields: [
        "id",
        "status",
        "title",
        "categories.id",
        "categories.name",
        "product_profile.brand.id",
        "product_profile.brand.name",
        "product_profile.brand.is_active",
        "product_profile.product_concerns.concern.id",
        "product_profile.product_concerns.concern.name",
        "product_profile.product_concerns.concern.is_active",
      ],
      filters: { id: productIds } as any,
      pagination: { take: productIds.length },
    })
    const products = data as SearchProduct[]
    const targetIds = new Set<string>(productIds)
    for (const product of products) {
      const profile = product.product_profile
      if (profile?.brand?.id) targetIds.add(profile.brand.id)
      for (const category of product.categories ?? []) targetIds.add(category.id)
      for (const item of profile?.product_concerns ?? []) {
        if (item.concern?.id) targetIds.add(item.concern.id)
      }
    }
    const aliases = (await (
      catalogService as CatalogModuleService & {
        listCatalogAliases: (filters: {
          target_id: string[]
        }) => Promise<SearchAlias[]>
      }
    ).listCatalogAliases({
      target_id: [...targetIds],
    })) as SearchAlias[]
    const existing = await catalogService.listCatalogSearchDocuments({
      product_id: productIds,
    })
    const existingByProduct = new Map(
      existing.map((document) => [document.product_id, document]),
    )
    const productById = new Map(products.map((product) => [product.id, product]))
    let rebuilt = 0
    let unchanged = 0
    let removed = 0

    for (const productId of productIds) {
      const product = productById.get(productId)
      const current = existingByProduct.get(productId)
      const document = product
        ? buildCatalogSearchDocumentInput({
            product,
            aliases,
            publishedAt: current?.published_at ?? rebuiltAt,
          })
        : null
      if (!document) {
        if (await catalogService.removeSearchDocument(productId)) removed += 1
        continue
      }
      const result = await catalogService.upsertSearchDocument(document)
      if (result.changed) rebuilt += 1
      else unchanged += 1
    }

    return new StepResponse({ rebuilt, unchanged, removed })
  },
)

export const rebuildCatalogSearchDocumentsWorkflow = createWorkflow(
  "rebuild-catalog-search-documents",
  (input: RebuildCatalogSearchDocumentsInput) =>
    new WorkflowResponse(rebuildSearchDocumentsStep(input)),
)
