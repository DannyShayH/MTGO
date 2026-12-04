import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261203235032 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "refund_obligation" add column if not exists "paid_amount" numeric null, add column if not exists "raw_paid_amount" jsonb null;`,
    )
    // A Partial refund recorded before #312 keeps what it showed: its refund
    // plus the amount retained. The captures belong to the Payment Module,
    // which a module migration does not read; an earlier refund outside
    // MTOGO's flows is rare and Partial refunds are only days old.
    this.addSql(
      `update "refund_obligation" set "paid_amount" = "amount" + "retained_amount", "raw_paid_amount" = jsonb_build_object('value', (("raw_amount"->>'value')::numeric + ("raw_retained_amount"->>'value')::numeric)::text, 'precision', 20) where "retained_amount" is not null and "paid_amount" is null;`,
    )
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "refund_obligation" drop column if exists "paid_amount", drop column if exists "raw_paid_amount";`,
    )
  }
}
