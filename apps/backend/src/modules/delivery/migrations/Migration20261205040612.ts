import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261205040612 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "intended_delivery" add column if not exists "trip_duration_s" integer null;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "intended_delivery" drop column if exists "trip_duration_s";`,
    )
  }
}
