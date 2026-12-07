import { sql, type Kysely } from "kysely";

// Habits with a weekly target: "3 times a week, any days" (lib/habits/weekly.ts).
// Null: a set-days habit, as before. 1 to 6; seven a week is every day.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .alterTable("habits")
    .addColumn("weekly_target", "smallint", (col) => col.check(sql`weekly_target between 1 and 6`))
    .execute();
}

export async function down(db: Kysely<unknown>) {
  // Dropping the column drops its check too.
  await db.schema.alterTable("habits").dropColumn("weekly_target").execute();
}
