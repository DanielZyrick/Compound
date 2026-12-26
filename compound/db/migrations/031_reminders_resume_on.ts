import type { Kysely } from "kysely";

// Pausing reminders (Settings → Reminders → Pause reminders): the user's local
// date reminders start again on. Before it, the hourly check sends nothing;
// from it, they come back on their own. Null means not paused; a date in the
// past is simply over.
export async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("users").addColumn("reminders_resume_on", "date").execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("users").dropColumn("reminders_resume_on").execute();
}
