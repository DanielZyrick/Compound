import type { Kysely } from "kysely";

// A goal's first deadline, saved the first time the deadline is extended (and
// never changed after). Null: never extended. Lets the recap and the goal page
// say "extended from …" instead of measuring only against the new date.
export async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("goals").addColumn("original_deadline", "date").execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.alterTable("goals").dropColumn("original_deadline").execute();
}
