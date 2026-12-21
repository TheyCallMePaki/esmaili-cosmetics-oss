import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260911112519 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "import_row" drop constraint if exists "import_row_run_number_unique";`);
    this.addSql(`create table if not exists "import_run" ("id" text not null, "adapter_id" text not null, "preview_version" integer not null default 1, "source_digest_sha256" text not null, "source_byte_count" integer not null, "source_file_name" text not null, "source_media_type" text not null, "created_by" text not null, "total_rows" integer not null, "new_count" integer not null, "changed_count" integer not null, "unchanged_count" integer not null, "warning_count" integer not null, "rejected_count" integer not null, "summary_warnings" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "import_run_pkey" primary key ("id"), constraint import_run_preview_version_positive check (preview_version > 0), constraint import_run_source_bytes_positive check (source_byte_count > 0), constraint import_run_total_rows_non_negative check (total_rows >= 0), constraint import_run_new_count_non_negative check (new_count >= 0), constraint import_run_changed_count_non_negative check (changed_count >= 0), constraint import_run_unchanged_count_non_negative check (unchanged_count >= 0), constraint import_run_warning_count_non_negative check (warning_count >= 0), constraint import_run_rejected_count_non_negative check (rejected_count >= 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_run_deleted_at" ON "import_run" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_run_digest" ON "import_run" ("source_digest_sha256") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "import_row" ("id" text not null, "import_run_id" text not null, "adapter_id" text not null, "row_number" integer not null, "state" text check ("state" in ('new', 'changed', 'unchanged', 'warning', 'rejected')) not null, "stable_sku" text null, "source_title" text null, "source_imported_value_toman" numeric null, "source_stock" integer null, "original_values" jsonb not null, "differences" jsonb not null, "rejections" jsonb not null, "raw_source_imported_value_toman" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "import_row_pkey" primary key ("id"), constraint import_row_number_positive check (row_number > 0), constraint import_row_imported_value_non_negative check (source_imported_value_toman IS NULL OR source_imported_value_toman >= 0), constraint import_row_stock_non_negative check (source_stock IS NULL OR source_stock >= 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_row_import_run_id" ON "import_row" ("import_run_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_row_deleted_at" ON "import_row" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_import_row_run_number_unique" ON "import_row" ("import_run_id", "row_number") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_row_run_state" ON "import_row" ("import_run_id", "state") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_row_stable_sku" ON "import_row" ("stable_sku") WHERE deleted_at IS NULL AND stable_sku IS NOT NULL;`);

    this.addSql(`alter table if exists "import_row" add constraint "import_row_import_run_id_foreign" foreign key ("import_run_id") references "import_run" ("id") on update cascade on delete cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "import_row" drop constraint if exists "import_row_import_run_id_foreign";`);

    this.addSql(`drop table if exists "import_run" cascade;`);

    this.addSql(`drop table if exists "import_row" cascade;`);
  }

}
