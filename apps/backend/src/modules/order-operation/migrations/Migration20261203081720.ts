import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261203081720 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "order_operation" add column if not exists "requested_delivery_at" timestamptz null;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "order_operation" drop column if exists "requested_delivery_at";`,
    )
  }
}
