import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261203120936 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refund_obligation" add column if not exists "refund_percentage" integer null, add column if not exists "retained_amount" numeric null, add column if not exists "raw_retained_amount" jsonb null;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "refund_obligation" drop column if exists "refund_percentage", drop column if exists "retained_amount", drop column if exists "raw_retained_amount";`,
    )
  }
}
