import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261201100814 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "opening_hours_period" ("id" text not null, "weekday" integer not null, "opens_at" integer not null, "closes_at" integer not null, "restaurant_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "opening_hours_period_pkey" primary key ("id"));`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_opening_hours_period_restaurant_id" ON "opening_hours_period" ("restaurant_id") WHERE deleted_at IS NULL;`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_opening_hours_period_deleted_at" ON "opening_hours_period" ("deleted_at") WHERE deleted_at IS NULL;`,
    )

    this.addSql(
      `alter table if exists "opening_hours_period" add constraint "opening_hours_period_restaurant_id_foreign" foreign key ("restaurant_id") references "restaurant" ("id") on update cascade;`,
    )

    this.addSql(
      `alter table if exists "restaurant" add column if not exists "opening_hours_revision" integer not null default 0;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "opening_hours_period" cascade;`)

    this.addSql(
      `alter table if exists "restaurant" drop column if exists "opening_hours_revision";`,
    )
  }
}
