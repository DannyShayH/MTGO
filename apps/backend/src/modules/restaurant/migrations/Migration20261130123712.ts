import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261130123712 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant" add column if not exists "cuisines" text[] not null default '{}';`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant" drop column if exists "cuisines";`,
    )
  }
}
