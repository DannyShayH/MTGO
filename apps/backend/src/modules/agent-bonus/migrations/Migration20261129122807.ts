import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261129122807 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "bonus_month" drop constraint if exists "bonus_month_month_unique";`,
    )
    this.addSql(
      `alter table if exists "bonus_award" drop constraint if exists "bonus_award_month_agent_id_unique";`,
    )
    this.addSql(
      `create table if not exists "bonus_award" ("id" text not null, "month" text not null, "agent_id" text not null, "points" numeric not null, "delivery_count" integer not null, "amount" numeric not null, "raw_points" jsonb not null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "bonus_award_pkey" primary key ("id"), constraint bonus_award_amount_non_negative check (amount >= 0));`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_bonus_award_deleted_at" ON "bonus_award" ("deleted_at") WHERE deleted_at IS NULL;`,
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_bonus_award_month_agent_id_unique" ON "bonus_award" ("month", "agent_id") WHERE deleted_at IS NULL;`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_bonus_award_agent_id_month" ON "bonus_award" ("agent_id", "month") WHERE deleted_at IS NULL;`,
    )

    this.addSql(
      `create table if not exists "bonus_month" ("id" text not null, "month" text not null, "status" text check ("status" in ('finalized')) not null default 'finalized', "cut_off_at" timestamptz not null, "finalized_at" timestamptz not null, "commission" numeric not null, "reversals" numeric not null, "compensation" numeric not null, "balance" numeric not null, "pool" numeric null, "all_points" numeric not null, "dkk_per_point" numeric null, "total_awarded" numeric not null, "retained_remainder" numeric not null, "raw_commission" jsonb not null, "raw_reversals" jsonb not null, "raw_compensation" jsonb not null, "raw_balance" jsonb not null, "raw_pool" jsonb null, "raw_all_points" jsonb not null, "raw_dkk_per_point" jsonb null, "raw_total_awarded" jsonb not null, "raw_retained_remainder" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "bonus_month_pkey" primary key ("id"));`,
    )
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_bonus_month_deleted_at" ON "bonus_month" ("deleted_at") WHERE deleted_at IS NULL;`,
    )
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_bonus_month_month_unique" ON "bonus_month" ("month") WHERE deleted_at IS NULL;`,
    )

    // Finalized months and awards are never changed or removed (spec #53
    // §4), whatever writes to the database; a correction is a new record.
    this.addSql(
      `create or replace function "bonus_refuse_change"() returns trigger language plpgsql as $$ begin raise exception 'bonus_month_finalized' using errcode = 'check_violation'; end $$;`,
    )
    for (const table of ["bonus_month", "bonus_award"])
      this.addSql(
        `create trigger "${table}_finalized" before update or delete on "${table}" for each row execute function "bonus_refuse_change"();`,
      )
  }

  override async down(): Promise<void> {
    this.addSql(`drop function if exists "bonus_refuse_change"() cascade;`)
    this.addSql(`drop table if exists "bonus_award" cascade;`)

    this.addSql(`drop table if exists "bonus_month" cascade;`)
  }
}
