import { sql, type Kysely } from "kysely";

// Habit notes: one short line on a day's check-in ("ran 5 km"). It lives on
// the check-in row, so unticking a habit (which deletes the row) removes its
// note too. Null: no note. The length is also checked by the server's schema.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .alterTable("habit_checkins")
    .addColumn("note", "text", (col) => col.check(sql`char_length(note) between 1 and 140`))
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("habit_checkins").dropColumn("note").execute();
}
