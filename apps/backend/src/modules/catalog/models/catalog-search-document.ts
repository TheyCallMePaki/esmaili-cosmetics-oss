import { model } from "@medusajs/framework/utils"

export const CatalogSearchDocument = model
  .define("catalog_search_document", {
    id: model.id({ prefix: "catsearch" }).primaryKey(),
    product_id: model.text(),
    normalized_title: model.text().searchable(),
    normalized_brand: model.text().searchable(),
    normalized_categories: model.json<string[]>(),
    normalized_concerns: model.json<string[]>(),
    primary_tokens: model.json<string[]>(),
    reviewed_aliases: model.json<string[]>(),
    source_digest: model.text(),
    published_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_catalog_search_document_product_unique",
      on: ["product_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_catalog_search_document_source_digest",
      on: ["source_digest"],
      where: "deleted_at IS NULL",
    },
  ])

export default CatalogSearchDocument
