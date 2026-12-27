import type { Migration } from "kysely/migration";
import * as m001 from "./001_initial";
import * as m002 from "./002_onboarded_at";
import * as m003 from "./003_focus_areas";
import * as m004 from "./004_focus_area_description";
import * as m005 from "./005_tracks_and_ai_calls";
import * as m006 from "./006_lessons";
import * as m007 from "./007_daily_principles";
import * as m008 from "./008_reading_tracks";
import * as m009 from "./009_goals";
import * as m010 from "./010_money";
import * as m011 from "./011_notes";
import * as m012 from "./012_note_color";
import * as m013 from "./013_profiles";
import * as m014 from "./014_contacts";
import * as m015 from "./015_contact_touchpoints";
import * as m016 from "./016_calendar_connections";
import * as m017 from "./017_category_budgets";
import * as m018 from "./018_note_due_on";
import * as m019 from "./019_track_details";
import * as m020 from "./020_goal_details";
import * as m021 from "./021_demo_users";
import * as m022 from "./022_practice_exercises";
import * as m023 from "./023_retire_finished_track_habits";
import * as m024 from "./024_recurring_transactions";
import * as m025 from "./025_goal_original_deadline";
import * as m026 from "./026_habit_weekly_target";
import * as m027 from "./027_push_reminders";
import * as m028 from "./028_habit_rest_days";
import * as m029 from "./029_checkin_notes";
import * as m030 from "./030_scheduler_checks";
import * as m031 from "./031_reminders_resume_on";
import * as m032 from "./032_note_repeat";
import * as m033 from "./033_note_repeat_weekday";

// Every migration, listed by name. Kysely runs them in name order and records
// which ones are done in the kysely_migration table.
// To add one: create 00N_something.ts and add it here.
export const migrations: Record<string, Migration> = {
  "001_initial": m001,
  "002_onboarded_at": m002,
  "003_focus_areas": m003,
  "004_focus_area_description": m004,
  "005_tracks_and_ai_calls": m005,
  "006_lessons": m006,
  "007_daily_principles": m007,
  "008_reading_tracks": m008,
  "009_goals": m009,
  "010_money": m010,
  "011_notes": m011,
  "012_note_color": m012,
  "013_profiles": m013,
  "014_contacts": m014,
  "015_contact_touchpoints": m015,
  "016_calendar_connections": m016,
  "017_category_budgets": m017,
  "018_note_due_on": m018,
  "019_track_details": m019,
  "020_goal_details": m020,
  "021_demo_users": m021,
  "022_practice_exercises": m022,
  "023_retire_finished_track_habits": m023,
  "024_recurring_transactions": m024,
  "025_goal_original_deadline": m025,
  "026_habit_weekly_target": m026,
  "027_push_reminders": m027,
  "028_habit_rest_days": m028,
  "029_checkin_notes": m029,
  "030_scheduler_checks": m030,
  "031_reminders_resume_on": m031,
  "032_note_repeat": m032,
  "033_note_repeat_weekday": m033,
};
