import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * The Release time (#299): every existing Delivery was released at its
 * acceptance, so the backfill keeps each claim deadline and attention
 * deadline as it was.
 */
export class Migration20261202225341 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "intended_delivery" add column if not exists "release_at" timestamptz null;`,
    )
    this.addSql(
      `update "intended_delivery" set "release_at" = "accepted_at" where "release_at" is null;`,
    )
    this.addSql(
      `alter table if exists "intended_delivery" alter column "release_at" set not null;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "intended_delivery" drop column if exists "release_at";`,
    )
  }
}
