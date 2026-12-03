import { sql, type Kysely } from "kysely";

// A finished track's "Learn: …" habit used to stay active and due every day,
// though no lesson was left to tick it (and track habits can't be filled in
// by hand), so it sat unchecked and its streak broke. Finishing a track now
// archives its habit (lib/tracks/complete.ts). This does the same, once, for
// tracks finished before that: it archives the habit of every completed
// track, unless an active track still uses it. Check-ins are kept.
export async function up(db: Kysely<unknown>) {
  await sql`
    update habits
    set archived_at = now()
    where archived_at is null
      and id in (select habit_id from tracks where status = 'completed' and habit_id is not null)
      and not exists (select 1 from tracks where tracks.habit_id = habits.id and tracks.status = 'active')
  `.execute(db);
}

// Nothing to undo safely: which habits this archived isn't recorded, and
// bringing back a finished track's habit would only bring the bug back.
export async function down() {}
