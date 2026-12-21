import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261001224248 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "pricing_rule_version" drop constraint if exists "pricing_rule_version_status_check";`);

    this.addSql(`alter table if exists "pricing_rule_version" add column if not exists "discarded_by" text null, add column if not exists "discarded_at" timestamptz null;`);
    this.addSql(`alter table if exists "pricing_rule_version" add constraint "pricing_rule_version_status_check" check("status" in ('draft', 'active', 'superseded', 'discarded'));`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "pricing_rule_version" drop constraint if exists "pricing_rule_version_status_check";`);

    this.addSql(`alter table if exists "pricing_rule_version" drop column if exists "discarded_by", drop column if exists "discarded_at";`);

    this.addSql(`alter table if exists "pricing_rule_version" add constraint "pricing_rule_version_status_check" check("status" in ('draft', 'active', 'superseded'));`);
  }

}
