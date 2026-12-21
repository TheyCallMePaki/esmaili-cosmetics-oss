import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260912004459 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "import_run" add column if not exists "status" text check ("status" in ('preview', 'confirming', 'confirmed', 'invalidated')) not null default 'preview', add column if not exists "confirmed_by" text null, add column if not exists "confirmed_at" timestamptz null, add column if not exists "confirmation_summary" jsonb null, add column if not exists "invalidated_reason" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "import_run" drop column if exists "status", drop column if exists "confirmed_by", drop column if exists "confirmed_at", drop column if exists "confirmation_summary", drop column if exists "invalidated_reason";`);
  }

}
