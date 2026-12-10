import { sql, type Kysely } from "kysely";

// Reminders as phone and browser notifications (lib/reminders).
// - users.reminder_hour: the hour (0-23, in the user's timezone) to remind them
//   if habits are left; null means reminders are off.
// - users.reminded_on: the user's local date of the last reminder, so one is sent
//   at most once a day, however often the hourly check runs.
// - push_subscriptions: one row per device that turned notifications on. The
//   endpoint is the push service's address for that device; p256dh and auth are
//   its public keys, used to encrypt each message so only that device can read it.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .alterTable("users")
    .addColumn("reminder_hour", "smallint", (col) => col.check(sql`reminder_hour between 0 and 23`))
    .addColumn("reminded_on", "date")
    .execute();

  await db.schema
    .createTable("push_subscriptions")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("endpoint", "text", (col) => col.notNull().unique())
    .addColumn("p256dh", "text", (col) => col.notNull())
    .addColumn("auth", "text", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema.createIndex("push_subscriptions_user_id_idx").on("push_subscriptions").column("user_id").execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("push_subscriptions").execute();
  await db.schema.alterTable("users").dropColumn("reminder_hour").dropColumn("reminded_on").execute();
}
