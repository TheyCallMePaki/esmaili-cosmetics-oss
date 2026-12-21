import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260912004605 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "audit_event" drop constraint if exists "audit_event_idempotency_key_unique";`);
    this.addSql(`create table if not exists "audit_event" ("id" text not null, "actor_id" text not null, "action" text not null, "target_type" text not null, "target_id" text not null, "occurred_at" timestamptz not null, "import_run_id" text null, "digest_sha256" text null, "before_identifiers" jsonb not null, "after_identifiers" jsonb not null, "idempotency_key" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "audit_event_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_deleted_at" ON "audit_event" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_audit_event_idempotency_key_unique" ON "audit_event" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_audit_event_import_run" ON "audit_event" ("import_run_id") WHERE deleted_at IS NULL AND import_run_id IS NOT NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "audit_event" cascade;`);
  }

}
