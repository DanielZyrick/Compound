import "server-only";
import { sql, type Expression, type SqlBool } from "kysely";
import { db } from "@/lib/db";
import { containsPattern } from "@/lib/contacts/follow-up";
import { PER_KIND, toResults, type SearchResult } from "./results";

/**
 * Searches everything the user owns by name: habits, goals, tracks, lesson
 * titles, notes (title and text) and contacts (name, role, company). Each kind
 * gives at most PER_KIND, names that start with the search first. Every query
 * is limited to the user's own rows.
 */
export async function searchUserData(userId: string, query: string): Promise<SearchResult[]> {
  const pattern = containsPattern(query);
  const prefix = pattern.slice(1); // "abc%": starts with
  const startsFirst = (column: Expression<string>) => sql<SqlBool>`${column} ilike ${prefix}`;

  const [habits, goals, tracks, lessons, notes, contacts] = await Promise.all([
    db
      .selectFrom("habits")
      .select(["id", "name", (eb) => eb("archived_at", "is not", null).$castTo<boolean>().as("archived")])
      .where("user_id", "=", userId)
      .where("name", "ilike", pattern)
      .orderBy((eb) => startsFirst(eb.ref("name")), (ob) => ob.desc())
      .orderBy("name")
      .limit(PER_KIND)
      .execute(),
    db
      .selectFrom("goals")
      .select(["id", "title", "status"])
      .where("user_id", "=", userId)
      .where("title", "ilike", pattern)
      .orderBy((eb) => startsFirst(eb.ref("title")), (ob) => ob.desc())
      .orderBy("title")
      .limit(PER_KIND)
      .execute(),
    db
      .selectFrom("tracks")
      .select(["id", "title", "status"])
      .where("user_id", "=", userId)
      .where((eb) => eb.or([eb("title", "ilike", pattern), eb("topic", "ilike", pattern)]))
      .orderBy((eb) => startsFirst(eb.ref("title")), (ob) => ob.desc())
      .orderBy("title")
      .limit(PER_KIND)
      .execute(),
    // Lesson titles from tracks still in use (not archived).
    db
      .selectFrom("track_days")
      .innerJoin("tracks", "tracks.id", "track_days.track_id")
      .select(["tracks.id as track_id", "tracks.title as track_title", "track_days.day_number", "track_days.title"])
      .where("tracks.user_id", "=", userId)
      .where("tracks.status", "!=", "archived")
      .where("track_days.title", "ilike", pattern)
      .orderBy((eb) => startsFirst(eb.ref("track_days.title")), (ob) => ob.desc())
      .orderBy("tracks.title")
      .orderBy("track_days.day_number")
      .limit(PER_KIND)
      .execute(),
    // Open notes before done ones.
    db
      .selectFrom("notes")
      .select(["id", "title", (eb) => eb("done_at", "is not", null).$castTo<boolean>().as("done")])
      .where("user_id", "=", userId)
      .where((eb) => eb.or([eb("title", "ilike", pattern), eb("body", "ilike", pattern)]))
      .orderBy((eb) => eb("done_at", "is not", null))
      .orderBy((eb) => startsFirst(eb.ref("title")), (ob) => ob.desc())
      .orderBy("updated_at", (ob) => ob.desc())
      .limit(PER_KIND)
      .execute(),
    db
      .selectFrom("contacts")
      .select(["id", "name", "role", "company"])
      .where("user_id", "=", userId)
      .where((eb) =>
        eb.or([eb("name", "ilike", pattern), eb("company", "ilike", pattern), eb("role", "ilike", pattern)]),
      )
      .orderBy((eb) => startsFirst(eb.ref("name")), (ob) => ob.desc())
      .orderBy("name")
      .limit(PER_KIND)
      .execute(),
  ]);

  return toResults({ habits, goals, tracks, lessons, notes, contacts });
}
