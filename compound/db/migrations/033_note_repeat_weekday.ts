import { sql, type Kysely } from "kysely";

// Weekly to-dos remember their weekday too (lib/notes/repeat.ts), as monthly
// ones remember their day of the month, so snoozing one ("Snooze → Tomorrow")
// moves only that one: the next copy still falls on its weekday.
// notes.repeat_day is now 1-7 (Monday to Sunday, ISO) for weekly, 1-31 for
// monthly, and null otherwise. Weekly to-dos saved before this get the weekday
// of their due date. A weekly one may still have none: the old code, serving the
// site while the production build runs this, saves weekly to-dos without it, and
// the rule then takes the due date's weekday (nextDue).
export async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("notes").dropConstraint("notes_monthly_repeat_day").execute();
  await sql`update notes set repeat_day = extract(isodow from due_on) where repeat = 'weekly'`.execute(db);
  await db.schema
    .alterTable("notes")
    .addCheckConstraint(
      "notes_repeat_day",
      sql`case repeat when 'weekly' then coalesce(repeat_day between 1 and 7, true) when 'monthly' then repeat_day is not null else repeat_day is null end`,
    )
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("notes").dropConstraint("notes_repeat_day").execute();
  await sql`update notes set repeat_day = null where repeat = 'weekly'`.execute(db);
  await db.schema
    .alterTable("notes")
    .addCheckConstraint("notes_monthly_repeat_day", sql`(repeat is not distinct from 'monthly') = (repeat_day is not null)`)
    .execute();
}
