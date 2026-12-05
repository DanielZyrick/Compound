import { sql, type Kysely } from "kysely";

// Repeating money: rent, bills, subscriptions, salary. A rule says "this
// amount, this category, every month on this day"; Money lists it each month
// and the user adds it with one tap (lib/money/recurring.ts). Nothing is added
// on its own. A transaction added from a rule points back to it, which is how
// "already added this month" is known.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("recurring_transactions")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("kind", "text", (col) => col.notNull())
    .addColumn("amount_cents", "integer", (col) => col.notNull())
    // Cascade (not restrict, as on transactions): categories are only ever
    // deleted with their user, and a rule is nothing without its category.
    .addColumn("category_id", "uuid", (col) => col.notNull().references("money_categories.id").onDelete("cascade"))
    .addColumn("note", "text")
    // 29 to 31 fall on the month's last day in shorter months.
    .addColumn("day_of_month", "integer", (col) => col.notNull())
    // The first transaction's date: never due before it.
    .addColumn("starts_on", "date", (col) => col.notNull())
    .addColumn("stopped_at", "timestamptz")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addCheckConstraint("recurring_transactions_kind_check", sql`kind in ('expense', 'income')`)
    .addCheckConstraint("recurring_transactions_amount_check", sql`amount_cents > 0`)
    .addCheckConstraint("recurring_transactions_day_check", sql`day_of_month between 1 and 31`)
    .execute();

  await db.schema
    .createIndex("recurring_transactions_user_id_index")
    .on("recurring_transactions")
    .column("user_id")
    .execute();

  // Deleting a rule leaves its transactions, which are real money.
  await db.schema
    .alterTable("transactions")
    .addColumn("recurring_id", "uuid", (col) => col.references("recurring_transactions.id").onDelete("set null"))
    .execute();

  // At most one transaction per rule per month, so a double tap on Add (or an
  // edit that moves one into a month that has it) can't count it twice.
  await sql`
    create unique index transactions_recurring_month_unique
    on transactions (recurring_id, date_trunc('month', occurred_on::timestamp))
    where recurring_id is not null
  `.execute(db);
}

export async function down(db: Kysely<unknown>) {
  await sql`drop index if exists transactions_recurring_month_unique`.execute(db);
  await db.schema.alterTable("transactions").dropColumn("recurring_id").execute();
  await db.schema.dropTable("recurring_transactions").execute();
}
