import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260915221745 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "catalog_search_document" drop constraint if exists "catalog_search_document_product_unique";`);
    this.addSql(`create table if not exists "catalog_search_document" ("id" text not null, "product_id" text not null, "normalized_title" text not null, "normalized_brand" text not null, "normalized_categories" jsonb not null, "normalized_concerns" jsonb not null, "primary_tokens" jsonb not null, "reviewed_aliases" jsonb not null, "source_digest" text not null, "published_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "catalog_search_document_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_catalog_search_document_deleted_at" ON "catalog_search_document" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_search_document_product_unique" ON "catalog_search_document" ("product_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_catalog_search_document_source_digest" ON "catalog_search_document" ("source_digest") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "catalog_search_document" cascade;`);
  }

}
