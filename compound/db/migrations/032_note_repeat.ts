import { sql, type Kysely } from "kysely";

// Repeating to-dos (lib/notes/repeat.ts). Ticking one off adds a fresh copy
// with the next due date, and the copy carries the repeat on.
// - repeat: daily, weekly or monthly; null for a one-off. Needs a due date.
// - repeat_day: the day of the month a monthly one keeps (1-31), so the 31st
//   comes back as the 31st after a shorter month.
// - repeated_from: the done note a copy was made from, so unticking that note
//   by mistake can remove the copy again. Set null if that note is deleted.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .alterTable("notes")
    .addColumn("repeat", "text", (col) => col.check(sql`repeat in ('daily', 'weekly', 'monthly')`))
    .addColumn("repeat_day", "smallint", (col) => col.check(sql`repeat_day between 1 and 31`))
    .addColumn("repeated_from", "uuid", (col) => col.references("notes.id").onDelete("set null"))
    .execute();
  await db.schema
    .alterTable("notes")
    .addCheckConstraint("notes_repeat_needs_due_on", sql`repeat is null or due_on is not null`)
    .execute();
  await db.schema
    .alterTable("notes")
    .addCheckConstraint("notes_monthly_repeat_day", sql`(repeat is not distinct from 'monthly') = (repeat_day is not null)`)
    .execute();
  await db.schema.createIndex("notes_repeated_from_idx").on("notes").column("repeated_from").execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropIndex("notes_repeated_from_idx").execute();
  await db.schema.alterTable("notes").dropConstraint("notes_monthly_repeat_day").execute();
  await db.schema.alterTable("notes").dropConstraint("notes_repeat_needs_due_on").execute();
  await db.schema.alterTable("notes").dropColumn("repeated_from").dropColumn("repeat_day").dropColumn("repeat").execute();
}
