import { sql, type Kysely } from "kysely";

// Rest days (lib/habits/rest.ts): a day a set-days habit was due but planned
// off (sick, travelling). It neither breaks nor adds to the streak, and there
// are at most 2 per habit per calendar month. Its own table, not a kind of
// check-in, so nothing that counts check-ins can mistake rest for done.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("habit_rest_days")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("habit_id", "uuid", (col) => col.notNull().references("habits.id").onDelete("cascade"))
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    // One rest per habit per day. This also indexes lookups by habit_id.
    .addUniqueConstraint("habit_rest_days_habit_id_date_unique", ["habit_id", "date"])
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("habit_rest_days").execute();
}
