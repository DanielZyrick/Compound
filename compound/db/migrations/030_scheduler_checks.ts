import { sql, type Kysely } from "kysely";

// When a scheduled job last called the app, one row per job ("reminders": the
// hourly reminder check from cron-job.org). The GitHub backup asks
// /api/reminders/health, which fails when it's late, so a scheduler that stops
// is noticed. Not about any user.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("scheduler_checks")
    .addColumn("job", "text", (col) => col.primaryKey())
    .addColumn("checked_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("scheduler_checks").execute();
}
