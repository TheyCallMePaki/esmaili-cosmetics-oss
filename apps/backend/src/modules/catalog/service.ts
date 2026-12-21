import { normalizeSearchText } from "@esmaili/catalog-domain"
import { MedusaError, MedusaService } from "@medusajs/framework/utils"
import { Brand } from "./models/brand"
import { CatalogAlias } from "./models/catalog-alias"
import { CatalogSearchDocument } from "./models/catalog-search-document"
import { Concern } from "./models/concern"
import { ProductAttribute } from "./models/product-attribute"
import { ProductConcern } from "./models/product-concern"
import { ProductProfile } from "./models/product-profile"

type CreateReviewedAliasInput = {
  target_type: "product" | "brand" | "category" | "concern"
  target_id: string
  value: string
  reviewed_by: string
  reviewed_at: Date
}

const CatalogModuleServiceBase = MedusaService({
  Brand,
  Concern,
  ProductProfile,
  ProductConcern,
  ProductAttribute,
  CatalogAlias,
  CatalogSearchDocument,
})

type SearchDocumentInput = {
  product_id: string
  normalized_title: string
  normalized_brand: string
  normalized_categories: string[]
  normalized_concerns: string[]
  primary_tokens: string[]
  reviewed_aliases: string[]
  source_digest: string
  published_at: Date | string
}

const DIGEST_PATTERN = /^[a-f0-9]{64}$/u
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u

const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message)
}

const requiredText = (name: string, value: string, maximum: number) => {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > maximum ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalid(`${name} is missing, too long, or contains control characters`)
  }
  return value
}

const normalizedText = (name: string, value: string, maximum: number) => {
  requiredText(name, value, maximum)
  if (normalizeSearchText(value) !== value) {
    invalid(`${name} must already be normalized`)
  }
  return value
}

const normalizedValues = (
  name: string,
  input: string[],
  options: { tokensOnly?: boolean } = {},
) => {
  if (!Array.isArray(input) || input.length > 200) {
    invalid(`${name} must be a bounded array`)
  }
  const seen = new Set<string>()
  for (const value of input) {
    normalizedText(name, value, 500)
    if (options.tokensOnly && value.includes(" ")) {
      invalid(`${name} must contain normalized individual tokens`)
    }
    if (seen.has(value)) invalid(`${name} must not contain duplicates`)
    seen.add(value)
  }
  return [...input]
}

class CatalogModuleService extends CatalogModuleServiceBase {
  private readonly unsafeCreateCatalogSearchDocuments: (data: any) => Promise<any>
  private readonly unsafeUpdateCatalogSearchDocuments: (data: any) => Promise<any>
  private readonly unsafeSoftDeleteCatalogSearchDocuments: (
    ids: string[],
  ) => Promise<any>

  constructor(...args: any[]) {
    super(...args)
    this.unsafeCreateCatalogSearchDocuments = (
      this as any
    ).createCatalogSearchDocuments.bind(this)
    this.unsafeUpdateCatalogSearchDocuments = (
      this as any
    ).updateCatalogSearchDocuments.bind(this)
    this.unsafeSoftDeleteCatalogSearchDocuments = (
      this as any
    ).softDeleteCatalogSearchDocuments.bind(this)

    const protectedMutation = async () => {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Catalog search documents must be changed through the rebuild service",
      )
    }
    for (const method of [
      "createCatalogSearchDocuments",
      "updateCatalogSearchDocuments",
      "deleteCatalogSearchDocuments",
      "softDeleteCatalogSearchDocuments",
    ]) {
      Object.defineProperty(this, method, {
        configurable: true,
        value: protectedMutation,
      })
    }
  }

  private validateSearchDocument(input: SearchDocumentInput) {
    const publishedAt = new Date(input.published_at)
    if (Number.isNaN(publishedAt.valueOf())) {
      invalid("Catalog search document publication time is invalid")
    }
    if (!DIGEST_PATTERN.test(input.source_digest)) {
      invalid("Catalog search document digest must be lowercase SHA-256")
    }
    return {
      product_id: requiredText("Catalog search product ID", input.product_id, 128),
      normalized_title: normalizedText(
        "Catalog search title",
        input.normalized_title,
        500,
      ),
      normalized_brand: normalizedText(
        "Catalog search brand",
        input.normalized_brand,
        200,
      ),
      normalized_categories: normalizedValues(
        "Catalog search categories",
        input.normalized_categories,
      ),
      normalized_concerns: normalizedValues(
        "Catalog search concerns",
        input.normalized_concerns,
      ),
      primary_tokens: normalizedValues(
        "Catalog search tokens",
        input.primary_tokens,
        { tokensOnly: true },
      ),
      reviewed_aliases: normalizedValues(
        "Catalog search aliases",
        input.reviewed_aliases,
      ),
      source_digest: input.source_digest,
      published_at: publishedAt,
    }
  }

  async upsertSearchDocument(input: SearchDocumentInput) {
    const validated = this.validateSearchDocument(input)
    const [existing] = await this.listCatalogSearchDocuments({
      product_id: validated.product_id,
    })
    if (existing?.source_digest === validated.source_digest) {
      return { document: existing, changed: false }
    }
    if (existing) {
      const document = await this.unsafeUpdateCatalogSearchDocuments({
        id: existing.id,
        ...validated,
      })
      return { document, changed: true }
    }
    const document = await this.unsafeCreateCatalogSearchDocuments(validated)
    return { document, changed: true }
  }

  async removeSearchDocument(productId: string) {
    requiredText("Catalog search product ID", productId, 128)
    const existing = await this.listCatalogSearchDocuments({
      product_id: productId,
    })
    if (!existing.length) return false
    await this.unsafeSoftDeleteCatalogSearchDocuments(
      existing.map((document) => document.id),
    )
    return true
  }

  async createReviewedAlias(input: CreateReviewedAliasInput) {
    const normalizedValue = normalizeSearchText(input.value)

    if (!normalizedValue) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog aliases must contain searchable text",
      )
    }

    // Medusa's runtime pluralizer generates `createCatalogAliases`, while its
    // type-level pluralizer exposes the same helper as `createCatalogAlias`.
    const createCatalogAliases = (
      this as unknown as {
        createCatalogAliases: CatalogModuleService["createCatalogAlias"]
      }
    ).createCatalogAliases

    return createCatalogAliases.call(this, {
      ...input,
      value: input.value.normalize("NFKC").trim(),
      normalized_value: normalizedValue,
    })
  }
}

export default CatalogModuleService
