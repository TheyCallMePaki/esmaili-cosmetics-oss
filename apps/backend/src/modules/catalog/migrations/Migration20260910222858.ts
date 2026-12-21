import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260910222858 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "product_attribute" drop constraint if exists "product_attribute_unique";`);
    this.addSql(`alter table if exists "product_concern" drop constraint if exists "product_concern_unique";`);
    this.addSql(`alter table if exists "concern" drop constraint if exists "concern_handle_unique";`);
    this.addSql(`alter table if exists "catalog_alias" drop constraint if exists "catalog_alias_target_normalized_unique";`);
    this.addSql(`alter table if exists "brand" drop constraint if exists "brand_handle_unique";`);
    this.addSql(`create table if not exists "brand" ("id" text not null, "name" text not null, "handle" text not null, "rank" integer not null default 0, "is_active" boolean not null default true, "source_reference" text null, "reviewed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "brand_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_brand_deleted_at" ON "brand" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_brand_handle_unique" ON "brand" ("handle") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_brand_rank" ON "brand" ("rank") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "catalog_alias" ("id" text not null, "target_type" text check ("target_type" in ('product', 'brand', 'category', 'concern')) not null, "target_id" text not null, "value" text not null, "normalized_value" text not null, "reviewed_by" text not null, "reviewed_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "catalog_alias_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_catalog_alias_deleted_at" ON "catalog_alias" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_catalog_alias_target_normalized_unique" ON "catalog_alias" ("target_type", "target_id", "normalized_value") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_catalog_alias_normalized" ON "catalog_alias" ("normalized_value") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "concern" ("id" text not null, "name" text not null, "handle" text not null, "description" text null, "rank" integer not null default 0, "is_active" boolean not null default true, "source_reference" text null, "reviewed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "concern_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_concern_deleted_at" ON "concern" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_concern_handle_unique" ON "concern" ("handle") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_concern_rank" ON "concern" ("rank") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_profile" ("id" text not null, "brand_id" text not null, "factual_review_state" text check ("factual_review_state" in ('draft', 'source_recorded', 'reviewed')) not null default 'draft', "is_featured" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_profile_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_profile_brand_id" ON "product_profile" ("brand_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_profile_deleted_at" ON "product_profile" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_concern" ("id" text not null, "product_profile_id" text not null, "concern_id" text not null, "rank" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_concern_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_concern_product_profile_id" ON "product_concern" ("product_profile_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_concern_concern_id" ON "product_concern" ("concern_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_concern_deleted_at" ON "product_concern" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_concern_unique" ON "product_concern" ("product_profile_id", "concern_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_attribute" ("id" text not null, "product_profile_id" text not null, "code" text not null, "value" text not null, "label" text not null, "display_value" text not null, "is_filterable" boolean not null default true, "rank" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_attribute_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_attribute_product_profile_id" ON "product_attribute" ("product_profile_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_attribute_deleted_at" ON "product_attribute" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_attribute_unique" ON "product_attribute" ("product_profile_id", "code", "value") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_attribute_filter" ON "product_attribute" ("code", "value") WHERE deleted_at IS NULL AND is_filterable = true;`);

    this.addSql(`alter table if exists "product_profile" add constraint "product_profile_brand_id_foreign" foreign key ("brand_id") references "brand" ("id") on update cascade;`);

    this.addSql(`alter table if exists "product_concern" add constraint "product_concern_product_profile_id_foreign" foreign key ("product_profile_id") references "product_profile" ("id") on update cascade on delete cascade;`);
    this.addSql(`alter table if exists "product_concern" add constraint "product_concern_concern_id_foreign" foreign key ("concern_id") references "concern" ("id") on update cascade;`);

    this.addSql(`alter table if exists "product_attribute" add constraint "product_attribute_product_profile_id_foreign" foreign key ("product_profile_id") references "product_profile" ("id") on update cascade on delete cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "product_profile" drop constraint if exists "product_profile_brand_id_foreign";`);

    this.addSql(`alter table if exists "product_concern" drop constraint if exists "product_concern_concern_id_foreign";`);

    this.addSql(`alter table if exists "product_concern" drop constraint if exists "product_concern_product_profile_id_foreign";`);

    this.addSql(`alter table if exists "product_attribute" drop constraint if exists "product_attribute_product_profile_id_foreign";`);

    this.addSql(`drop table if exists "brand" cascade;`);

    this.addSql(`drop table if exists "catalog_alias" cascade;`);

    this.addSql(`drop table if exists "concern" cascade;`);

    this.addSql(`drop table if exists "product_profile" cascade;`);

    this.addSql(`drop table if exists "product_concern" cascade;`);

    this.addSql(`drop table if exists "product_attribute" cascade;`);
  }

}
