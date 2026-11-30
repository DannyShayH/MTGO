import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261130142626 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant_history_entry" drop constraint if exists "restaurant_history_entry_kind_check";`,
    )

    this.addSql(
      `alter table if exists "restaurant" add column if not exists "description_da" text null, add column if not exists "description_en" text null;`,
    )
    this.addSql(
      `alter table if exists "restaurant" add constraint restaurant_description_da_length check(char_length(description_da) <= 160);`,
    )
    this.addSql(
      `alter table if exists "restaurant" add constraint restaurant_description_en_length check(char_length(description_en) <= 160);`,
    )

    this.addSql(
      `alter table if exists "restaurant_history_entry" add constraint "restaurant_history_entry_kind_check" check("kind" in ('activated', 'deactivated', 'opened', 'closed', 'description_changed'));`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant_history_entry" drop constraint if exists "restaurant_history_entry_kind_check";`,
    )

    this.addSql(
      `alter table if exists "restaurant" drop constraint if exists restaurant_description_da_length;`,
    )
    this.addSql(
      `alter table if exists "restaurant" drop constraint if exists restaurant_description_en_length;`,
    )
    this.addSql(
      `alter table if exists "restaurant" drop column if exists "description_da", drop column if exists "description_en";`,
    )

    // The older check has no description changes, so their entries go first.
    this.addSql(
      `delete from "restaurant_history_entry" where "kind" = 'description_changed';`,
    )
    this.addSql(
      `alter table if exists "restaurant_history_entry" add constraint "restaurant_history_entry_kind_check" check("kind" in ('activated', 'deactivated', 'opened', 'closed'));`,
    )
  }
}
