import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** The exact zero a bigNumber column stores in its raw column. */
const RAW_ZERO = `'{"value":"0","precision":20}'::jsonb`

export class Migration20261129141543 extends Migration {
  override async up(): Promise<void> {
    // Months finalized before #239 used no Carried loss in; their Carried
    // loss out follows from their stored balance alone. Filling these new
    // columns once is the only write the no-change trigger lets through: it
    // changes no stored figure (spec #53 §4, ADR-0014).
    this.addSql(
      `alter table if exists "bonus_month" add column if not exists "carried_loss_in" numeric not null default 0, add column if not exists "carried_loss_out" numeric not null default 0, add column if not exists "evidence_warning" jsonb null, add column if not exists "raw_carried_loss_in" jsonb not null default ${RAW_ZERO}, add column if not exists "raw_carried_loss_out" jsonb not null default ${RAW_ZERO};`,
    )
    this.addSql(
      `alter table "bonus_month" disable trigger "bonus_month_finalized";`,
    )
    this.addSql(
      `update "bonus_month" set "carried_loss_out" = -"balance", "raw_carried_loss_out" = jsonb_build_object('value', (-"balance")::text, 'precision', 20) where "balance" < 0;`,
    )
    this.addSql(
      `alter table "bonus_month" enable trigger "bonus_month_finalized";`,
    )
    this.addSql(
      `alter table "bonus_month" alter column "carried_loss_in" drop default, alter column "carried_loss_out" drop default, alter column "raw_carried_loss_in" drop default, alter column "raw_carried_loss_out" drop default;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "bonus_month" drop column if exists "carried_loss_in", drop column if exists "carried_loss_out", drop column if exists "evidence_warning", drop column if exists "raw_carried_loss_in", drop column if exists "raw_carried_loss_out";`,
    )
  }
}
