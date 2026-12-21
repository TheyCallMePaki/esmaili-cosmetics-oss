import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260911102226 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "variant_price_source" drop constraint if exists "variant_price_source_variant_unique";`);
    this.addSql(`alter table if exists "variant_price_source" drop constraint if exists "variant_price_source_sku_unique";`);
    this.addSql(`alter table if exists "pricing_override" drop constraint if exists "pricing_override_unique";`);
    this.addSql(`alter table if exists "pricing_rule_version" drop constraint if exists "pricing_rule_version_unique";`);
    this.addSql(`create table if not exists "pricing_rule_version" ("id" text not null, "version" integer not null, "revision" integer not null default 1, "status" text check ("status" in ('draft', 'active', 'superseded')) not null default 'draft', "global_margin_basis_points" integer not null, "rounding_direction" text check ("rounding_direction" in ('up', 'down', 'nearest')) not null, "rounding_quantum_toman" numeric not null, "created_by" text not null, "activated_by" text null, "activated_at" timestamptz null, "superseded_at" timestamptz null, "raw_rounding_quantum_toman" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "pricing_rule_version_pkey" primary key ("id"), constraint pricing_rule_version_number_positive check (version > 0), constraint pricing_rule_version_revision_positive check (revision > 0), constraint pricing_rule_version_margin_non_negative check (global_margin_basis_points >= 0), constraint pricing_rule_version_quantum_positive check (rounding_quantum_toman > 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_pricing_rule_version_deleted_at" ON "pricing_rule_version" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_pricing_rule_version_unique" ON "pricing_rule_version" ("version") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_pricing_rule_version_one_active" ON "pricing_rule_version" ("status") WHERE deleted_at IS NULL AND status = 'active';`);

    this.addSql(`create table if not exists "pricing_override" ("id" text not null, "pricing_rule_version_id" text not null, "scope" text check ("scope" in ('product', 'category')) not null, "target_id" text not null, "margin_basis_points" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "pricing_override_pkey" primary key ("id"), constraint pricing_override_margin_non_negative check (margin_basis_points >= 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_pricing_override_pricing_rule_version_id" ON "pricing_override" ("pricing_rule_version_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_pricing_override_deleted_at" ON "pricing_override" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_pricing_override_unique" ON "pricing_override" ("pricing_rule_version_id", "scope", "target_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "variant_price_source" ("id" text not null, "stable_sku" text not null, "product_id" text not null, "product_variant_id" text not null, "imported_value_toman" numeric not null, "selling_price_toman" numeric null, "source_import_row_id" text not null, "pricing_rule_version_id" text null, "raw_imported_value_toman" jsonb not null, "raw_selling_price_toman" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "variant_price_source_pkey" primary key ("id"), constraint variant_price_source_imported_non_negative check (imported_value_toman >= 0), constraint variant_price_source_selling_non_negative check (selling_price_toman IS NULL OR selling_price_toman >= 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_variant_price_source_pricing_rule_version_id" ON "variant_price_source" ("pricing_rule_version_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_variant_price_source_deleted_at" ON "variant_price_source" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_variant_price_source_sku_unique" ON "variant_price_source" ("stable_sku") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_variant_price_source_variant_unique" ON "variant_price_source" ("product_variant_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "pricing_override" add constraint "pricing_override_pricing_rule_version_id_foreign" foreign key ("pricing_rule_version_id") references "pricing_rule_version" ("id") on update cascade;`);

    this.addSql(`alter table if exists "variant_price_source" add constraint "variant_price_source_pricing_rule_version_id_foreign" foreign key ("pricing_rule_version_id") references "pricing_rule_version" ("id") on update cascade on delete set null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "pricing_override" drop constraint if exists "pricing_override_pricing_rule_version_id_foreign";`);

    this.addSql(`alter table if exists "variant_price_source" drop constraint if exists "variant_price_source_pricing_rule_version_id_foreign";`);

    this.addSql(`drop table if exists "pricing_rule_version" cascade;`);

    this.addSql(`drop table if exists "pricing_override" cascade;`);

    this.addSql(`drop table if exists "variant_price_source" cascade;`);
  }

}
