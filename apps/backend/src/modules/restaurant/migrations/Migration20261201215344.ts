import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261201215344 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant_history_entry" drop constraint if exists "restaurant_history_entry_actor_type_check";`,
    )

    this.addSql(
      `alter table if exists "restaurant_history_entry" add constraint "restaurant_history_entry_actor_type_check" check("actor_type" in ('user', 'restaurant_staff', 'opening_hours'));`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "restaurant_history_entry" drop constraint if exists "restaurant_history_entry_actor_type_check";`,
    )

    this.addSql(
      `delete from "restaurant_history_entry" where "actor_type" = 'opening_hours';`,
    )

    this.addSql(
      `alter table if exists "restaurant_history_entry" add constraint "restaurant_history_entry_actor_type_check" check("actor_type" in ('user', 'restaurant_staff'));`,
    )
  }
}
