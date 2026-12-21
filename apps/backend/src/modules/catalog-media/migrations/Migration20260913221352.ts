import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260913221352 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "media_derivative" drop constraint if exists "media_derivative_storage_key_unique";`);
    this.addSql(`alter table if exists "media_derivative" drop constraint if exists "media_derivative_asset_format_width_unique";`);
    this.addSql(`create table if not exists "media_asset" ("id" text not null, "product_id" text not null, "product_variant_id" text null, "purpose" text check ("purpose" in ('primary', 'gallery', 'texture', 'scale')) not null, "alt_text" text not null, "sort_order" integer not null default 0, "state" text check ("state" in ('missing', 'source_recorded', 'editing', 'review', 'approved')) not null default 'missing', "revision" integer not null default 0, "source_type" text check ("source_type" in ('manufacturer', 'authorized_distributor', 'packaging', 'store_owned')) not null, "source_url" text null, "store_owned_reference" text null, "permission_basis" text not null, "original_digest_sha256" text not null, "master_digest_sha256" text null, "master_storage_key" text null, "master_width" integer null, "master_height" integer null, "packaging_match_checklist" jsonb not null, "source_recorded_by" text not null, "source_recorded_at" timestamptz not null, "processed_by" text null, "processed_at" timestamptz null, "review_submitted_by" text null, "review_submitted_at" timestamptz null, "reviewed_by" text null, "reviewed_at" timestamptz null, "rejection_reason" text null, "approved_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "media_asset_pkey" primary key ("id"), constraint media_asset_revision_non_negative check (revision >= 0), constraint media_asset_sort_order_non_negative check (sort_order >= 0), constraint media_asset_master_width_positive check (master_width IS NULL OR master_width > 0), constraint media_asset_master_height_positive check (master_height IS NULL OR master_height > 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_media_asset_deleted_at" ON "media_asset" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_media_asset_product_state" ON "media_asset" ("product_id", "state") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_media_asset_variant" ON "media_asset" ("product_variant_id") WHERE deleted_at IS NULL AND product_variant_id IS NOT NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_media_asset_original_digest" ON "media_asset" ("original_digest_sha256") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "media_derivative" ("id" text not null, "media_asset_id" text not null, "format" text check ("format" in ('avif', 'webp')) not null, "width" integer not null, "height" integer not null, "mime_type" text check ("mime_type" in ('image/avif', 'image/webp')) not null, "byte_size" integer not null, "digest_sha256" text not null, "storage_key" text not null, "master_digest_sha256" text not null, "approved_by" text null, "approved_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "media_derivative_pkey" primary key ("id"), constraint media_derivative_width_positive check (width > 0), constraint media_derivative_height_positive check (height > 0), constraint media_derivative_byte_size_positive check (byte_size > 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_media_derivative_media_asset_id" ON "media_derivative" ("media_asset_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_media_derivative_deleted_at" ON "media_derivative" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_media_derivative_asset_format_width_unique" ON "media_derivative" ("media_asset_id", "format", "width") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_media_derivative_storage_key_unique" ON "media_derivative" ("storage_key") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "media_derivative" add constraint "media_derivative_media_asset_id_foreign" foreign key ("media_asset_id") references "media_asset" ("id") on update cascade on delete cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "media_derivative" drop constraint if exists "media_derivative_media_asset_id_foreign";`);

    this.addSql(`drop table if exists "media_asset" cascade;`);

    this.addSql(`drop table if exists "media_derivative" cascade;`);
  }

}
