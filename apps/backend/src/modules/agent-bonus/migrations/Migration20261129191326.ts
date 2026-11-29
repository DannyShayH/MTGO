import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261129191326 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "bonus_delivery" drop constraint if exists "bonus_delivery_month_delivery_id_unique";`,
    )
    this.addSql(
      `create table if not exists "bonus_delivery" ("id" text not null, "month" text not null, "agent_id" text not null, "delivery_id" text not null, "order_reference" integer not null, "handover_at" timestamptz not null, "picked_up_at" timestamptz not null, "food_value" numeric not null, "time_bonus" boolean not null, "rating_bonus" boolean not null, "points" numeric not null, "raw_food_value" jsonb not null, "raw_points" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "bonus_delivery_pkey" primary key ("id"));`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_bonus_delivery_deleted_at" ON "bonus_delivery" ("deleted_at") WHERE deleted_at IS NULL;`,
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_bonus_delivery_month_delivery_id_unique" ON "bonus_delivery" ("month", "delivery_id") WHERE deleted_at IS NULL;`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_bonus_delivery_agent_id_month" ON "bonus_delivery" ("agent_id", "month") WHERE deleted_at IS NULL;`,
    )
    // A finalized month's stored deliveries never change, like its month and
    // awards (spec #53 §4). Months finalized before this migration have none;
    // their explanation is still scored from the Feedback before their cut-off.
    this.addSql(
      `create trigger "bonus_delivery_finalized" before update or delete on "bonus_delivery" for each row execute function "bonus_refuse_change"();`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "bonus_delivery" cascade;`)
  }
}
