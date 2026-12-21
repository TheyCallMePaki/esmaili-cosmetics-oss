import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260914144519 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "review_reply" drop constraint if exists "review_reply_product_review_unique";`);
    this.addSql(`create table if not exists "product_review" ("id" text not null, "display_name" text not null, "text" text not null, "state" text check ("state" in ('pending', 'approved', 'rejected')) not null default 'pending', "verification" text check ("verification" in ('unverified', 'verified_purchase')) not null default 'unverified', "submitted_at" timestamptz not null, "revision" integer not null default 0, "moderated_by" text null, "moderated_at" timestamptz null, "rejection_reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_review_pkey" primary key ("id"), constraint product_review_revision_non_negative check (revision >= 0));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_review_deleted_at" ON "product_review" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_review_state_submitted_at" ON "product_review" ("state", "submitted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "review_reply" ("id" text not null, "product_review_id" text not null, "text" text not null, "replied_by" text not null, "replied_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "review_reply_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_review_reply_product_review_id" ON "review_reply" ("product_review_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_review_reply_deleted_at" ON "review_reply" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_review_reply_product_review_unique" ON "review_reply" ("product_review_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "review_reply" add constraint "review_reply_product_review_id_foreign" foreign key ("product_review_id") references "product_review" ("id") on update cascade on delete cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "review_reply" drop constraint if exists "review_reply_product_review_id_foreign";`);

    this.addSql(`drop table if exists "product_review" cascade;`);

    this.addSql(`drop table if exists "review_reply" cascade;`);
  }

}
