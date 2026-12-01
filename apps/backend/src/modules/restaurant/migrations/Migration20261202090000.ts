import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261202090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant" add column if not exists "opening_hours_settled_at" timestamptz null;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant" drop column if exists "opening_hours_settled_at";`,
    )
  }
}
