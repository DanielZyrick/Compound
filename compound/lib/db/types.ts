import type { ColumnType, Generated, Insertable, Selectable, Updateable } from "kysely";
import type { NoteColor } from "@/lib/notes/colors";
import type { NoteRepeat } from "@/lib/notes/repeat";

// timestamptz columns: read as Date, written as Date or ISO string.
type Timestamp = ColumnType<Date, Date | string, Date | string>;

// Same as Timestamp, but the database fills it in (default now()).
type CreatedAt = ColumnType<Date, Date | string | undefined, never>;

// date columns: always a "YYYY-MM-DD" string (see create-db.ts), never a Date,
// so a calendar day can't shift when converted between timezones.
export type CalendarDate = string;

export const GOALS = ["career", "business", "faith", "health", "custom"] as const;
export type Goal = (typeof GOALS)[number];

// Weekdays use JavaScript's numbering: 0 = Sunday ... 6 = Saturday.
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface UsersTable {
  id: Generated<string>;
  email: string;
  name: string | null;
  image: string | null;
  timezone: ColumnType<string, string | undefined, string>;
  created_at: CreatedAt;
  onboarded_at: Timestamp | null; // null until onboarding is finished
  currency: ColumnType<string, string | undefined, string>; // ISO code, e.g. "PHP"
  // A throwaway "Try the demo" account: never calls the AI or Google, deleted after 24 hours.
  is_demo: ColumnType<boolean, boolean | undefined, boolean>;
  // Reminders (lib/reminders): the hour (0-23, user's timezone) to send one, or null for off,
  // the user's local date of the last one sent, and the local date they start again after a pause (null: not paused).
  reminder_hour: ColumnType<number | null, number | null | undefined, number | null>;
  reminded_on: ColumnType<CalendarDate | null, CalendarDate | null | undefined, CalendarDate | null>;
  reminders_resume_on: ColumnType<CalendarDate | null, CalendarDate | null | undefined, CalendarDate | null>;
}

export interface FocusAreasTable {
  id: Generated<string>;
  user_id: string;
  goal: Goal;
  custom_label: string | null; // required when goal = 'custom', otherwise null
  description: string | null; // what the user wants to achieve; null on rows from before migration 004
  created_at: CreatedAt;
}

export interface HabitsTable {
  id: Generated<string>;
  user_id: string;
  name: string;
  schedule: ColumnType<Weekday[], Weekday[] | undefined, Weekday[]>;
  // "N times a week, any days" (1 to 6; lib/habits/weekly.ts): schedule is then every day. Null: set days.
  weekly_target: ColumnType<number | null, number | null | undefined, number | null>;
  created_at: CreatedAt;
  archived_at: Timestamp | null;
}

export interface HabitCheckinsTable {
  id: Generated<string>;
  habit_id: string;
  date: CalendarDate;
  /** One short line about the day ("ran 5 km"), 1-140 characters; null: none. */
  note: string | null;
  created_at: CreatedAt;
}

/** A planned day off for a set-days habit (lib/habits/rest.ts): neither breaks nor adds to the streak. */
export interface HabitRestDaysTable {
  id: Generated<string>;
  habit_id: string;
  date: CalendarDate;
  created_at: CreatedAt;
}

export const TRACK_TYPES = ["skill", "reading", "thinking"] as const;
export type TrackType = (typeof TRACK_TYPES)[number];
export const TRACK_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type TrackLevel = (typeof TRACK_LEVELS)[number];
export type TrackStatus = "active" | "completed" | "archived";

export interface TracksTable {
  id: Generated<string>;
  user_id: string;
  title: string;
  topic: string; // what the user asked to learn, in their words
  // Optional specifics in their words (what to focus on or skip). Sent to the
  // AI with the plan and every lesson. Null for reading tracks and old tracks.
  details: ColumnType<string | null, string | null | undefined, string | null>;
  type: TrackType;
  level: TrackLevel | null; // null for reading tracks
  reading_plan: string | null; // reading tracks: the fixed plan's id (lib/reading/plans.ts)
  total_days: number;
  start_date: CalendarDate;
  habit_id: string | null; // the habit a finished lesson checks off
  status: ColumnType<TrackStatus, TrackStatus | undefined, TrackStatus>;
  // ai: written by Claude; demo: the built-in example (no API key);
  // fixed: a reading plan from the code.
  plan_source: "ai" | "demo" | "fixed";
  created_at: CreatedAt;
}

export interface TrackDaysTable {
  id: Generated<string>;
  track_id: string;
  day_number: number; // 1 ... total_days
  title: string;
  summary: string;
  completed_at: Timestamp | null; // when the learner finished this day's lesson
}

export interface LessonsTable {
  id: Generated<string>;
  track_day_id: string;
  // JSON written once as a string; read as unknown and validated with Zod
  // (lib/lessons/schema.ts) before use.
  content: ColumnType<unknown, string, never>;
  source: "ai" | "demo";
  created_at: CreatedAt;
}

export interface AttemptsTable {
  id: Generated<string>;
  lesson_id: string;
  user_id: string;
  exercise_index: number;
  answer: string;
  is_correct: boolean | null; // null when not graded (demo mode)
  feedback: string | null;
  better_version: string | null;
  source: "auto" | "ai" | "demo"; // auto: multiple choice, graded by the server
  created_at: CreatedAt;
}

/** A fresh exercise for a mistake (an exercise in a lesson), and the answer once given. */
export interface PracticeExercisesTable {
  id: Generated<string>;
  user_id: string;
  lesson_id: string;
  exercise_index: number;
  // One exercise as JSON, written once; read as unknown and validated with Zod.
  content: ColumnType<unknown, string, never>;
  source: "ai" | "demo";
  answer: string | null;
  is_correct: boolean | null; // null until answered, or when not graded (demo mode)
  feedback: string | null;
  better_version: string | null;
  answered_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface AiCallsTable {
  id: Generated<string>;
  user_id: string;
  day: CalendarDate; // the user's local date, for the daily limit
  purpose: string;
  model: string;
  ok: boolean;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: CreatedAt;
}

export interface DailyPrinciplesTable {
  id: Generated<string>;
  user_id: string;
  date: CalendarDate; // the user's local date
  // JSON written once as a string; read as unknown and validated with Zod
  // (lib/principles/schema.ts) before use.
  content: ColumnType<unknown, string, never>;
  source: "ai" | "demo";
  reflection: string | null;
  created_at: CreatedAt;
}

export interface ReflectionsTable {
  id: Generated<string>;
  user_id: string;
  track_day_id: string; // one reflection per day
  text: string;
  created_at: CreatedAt;
  // Defaults to now() on insert; set explicitly when the reflection is edited.
  updated_at: ColumnType<Date, Date | string | undefined, Date | string>;
}

export type GoalStatus = "active" | "completed" | "archived";

export interface GoalsTable {
  id: Generated<string>;
  user_id: string;
  title: string;
  why: string; // the user's reason, in their own words
  // Optional specifics in their words: what done looks like, what they already
  // have, limits. Sent to the AI with the plan. Null for older goals.
  details: ColumnType<string | null, string | null | undefined, string | null>;
  start_date: CalendarDate;
  deadline: CalendarDate;
  // The first deadline, saved when it's first extended. Null: never extended.
  original_deadline: ColumnType<CalendarDate | null, CalendarDate | null | undefined, CalendarDate | null>;
  buffer_days: number; // days before the deadline kept free for setbacks
  status: ColumnType<GoalStatus, GoalStatus | undefined, GoalStatus>;
  plan_source: "ai" | "demo";
  // JSON written as a string; read as unknown and validated with Zod
  // (lib/goals/plan.ts) before use.
  guide: ColumnType<unknown, string | null, string | null>;
  created_at: CreatedAt;
  completed_at: Timestamp | null;
  target_cents: number | null; // optional savings target, in cents
}

export interface GoalMilestonesTable {
  id: Generated<string>;
  goal_id: string;
  position: number; // 1, 2, 3 ... in plan order
  title: string;
  description: string | null;
  weight: ColumnType<number, number | undefined, number>; // relative effort, 1–5
  planned_due: CalendarDate; // from the original plan; adjusted dates are calculated
}

export interface GoalStepsTable {
  id: Generated<string>;
  milestone_id: string;
  position: number;
  title: string;
  done_on: CalendarDate | null; // the user's local date when ticked off
  created_at: CreatedAt;
}

export type MoneyKind = "expense" | "income";

export interface MoneyCategoriesTable {
  id: Generated<string>;
  user_id: string;
  kind: MoneyKind;
  name: string;
  icon: string; // a key from lib/money/categories.ts
  position: number;
  monthly_budget_cents: number | null; // expense categories only; applies every month
  archived_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface TransactionsTable {
  id: Generated<string>;
  user_id: string;
  kind: MoneyKind;
  amount_cents: number; // whole cents, always positive; kind says which way
  category_id: string;
  note: string | null;
  occurred_on: CalendarDate; // the user's local date
  goal_id: string | null; // money saved toward a goal
  // The repeating item it was added from; one per item per month (unique index).
  recurring_id: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: CreatedAt;
}

/** A repeating expense or income, listed each month to add with one tap (lib/money/recurring.ts). */
export interface RecurringTransactionsTable {
  id: Generated<string>;
  user_id: string;
  kind: MoneyKind;
  amount_cents: number;
  category_id: string;
  note: string | null;
  day_of_month: number; // 1-31; past the month's end means its last day
  starts_on: CalendarDate; // never due before this date's month
  stopped_at: Timestamp | null;
  created_at: CreatedAt;
}

export interface NotesTable {
  id: Generated<string>;
  user_id: string;
  title: string;
  body: string | null;
  pinned: ColumnType<boolean, boolean | undefined, boolean>;
  color: ColumnType<NoteColor, NoteColor | undefined, NoteColor>; // sticky-note paper
  done_at: Timestamp | null; // when it was ticked off; null while open
  due_on: CalendarDate | null; // optional: the day a to-do should be done by
  // Repeating to-dos (lib/notes/repeat.ts): ticking one off adds a copy with the next due date.
  repeat: ColumnType<NoteRepeat | null, NoteRepeat | null | undefined, NoteRepeat | null>;
  repeat_day: ColumnType<number | null, number | null | undefined, number | null>; // weekly: 1-7 (Monday first); monthly: 1-31
  repeated_from: ColumnType<string | null, string | null | undefined, string | null>; // the done note a copy came from
  created_at: CreatedAt;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string>;
}

export const DAILY_MINUTES = [10, 20, 30, 60] as const;
export type DailyMinutes = (typeof DAILY_MINUTES)[number];

export interface ProfilesTable {
  user_id: string;
  role: string | null; // what they do, e.g. "Junior web developer"
  improve: string | null; // what they want to get better at
  skills: string | null; // what they already know
  interests: string | null;
  daily_minutes: DailyMinutes | null; // time for learning each day
  // JSON written once as a string; read as unknown and validated with Zod before use.
  recommendations: ColumnType<unknown, string | null | undefined, string | null>;
  recommended_at: Timestamp | null;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string>;
}

export interface ContactsTable {
  id: Generated<string>;
  user_id: string;
  name: string;
  company: string | null;
  role: string | null;
  where_met: string | null; // e.g. "DevCon Manila 2026" or "Referred by Ana"
  email: string | null;
  phone: string | null;
  linkedin: string | null; // an https:// link
  notes: string | null;
  follow_up_on: CalendarDate | null;
  goal_id: string | null; // the goal they can help with; unlinked if the goal is deleted
  created_at: CreatedAt;
  updated_at: ColumnType<Date, Date | string | undefined, Date | string>;
}

export interface ContactTouchpointsTable {
  id: Generated<string>;
  contact_id: string;
  happened_on: CalendarDate;
  note: string | null; // e.g. "Coffee chat, sent my portfolio"
  created_at: CreatedAt;
}

export interface CalendarConnectionsTable {
  user_id: string;
  google_email: string | null;
  refresh_token: string; // encrypted (lib/calendar/crypto.ts)
  access_token: string | null; // encrypted
  access_expires_at: Timestamp | null;
  connected_at: CreatedAt;
}

/** A device that turned on notifications (lib/reminders/push.ts). */
export interface PushSubscriptionsTable {
  id: Generated<string>;
  user_id: string;
  endpoint: string; // the push service's address for this device
  p256dh: string; // the device's public key (base64url), to encrypt messages for it
  auth: string; // the device's auth secret (base64url)
  created_at: CreatedAt;
}

/** When a scheduled job last called the app ("reminders": the hourly check). Not about any user. */
export interface SchedulerChecksTable {
  job: string;
  checked_at: Timestamp;
}

export interface Database {
  users: UsersTable;
  push_subscriptions: PushSubscriptionsTable;
  scheduler_checks: SchedulerChecksTable;
  focus_areas: FocusAreasTable;
  habits: HabitsTable;
  habit_checkins: HabitCheckinsTable;
  habit_rest_days: HabitRestDaysTable;
  tracks: TracksTable;
  track_days: TrackDaysTable;
  ai_calls: AiCallsTable;
  lessons: LessonsTable;
  attempts: AttemptsTable;
  practice_exercises: PracticeExercisesTable;
  daily_principles: DailyPrinciplesTable;
  reflections: ReflectionsTable;
  goals: GoalsTable;
  goal_milestones: GoalMilestonesTable;
  goal_steps: GoalStepsTable;
  money_categories: MoneyCategoriesTable;
  transactions: TransactionsTable;
  recurring_transactions: RecurringTransactionsTable;
  notes: NotesTable;
  profiles: ProfilesTable;
  contacts: ContactsTable;
  contact_touchpoints: ContactTouchpointsTable;
  calendar_connections: CalendarConnectionsTable;
}

// Row types for use in the rest of the app.
export type User = Selectable<UsersTable>;
export type NewUser = Insertable<UsersTable>;
export type UserUpdate = Updateable<UsersTable>;

export type FocusArea = Selectable<FocusAreasTable>;
export type NewFocusArea = Insertable<FocusAreasTable>;

export type Habit = Selectable<HabitsTable>;
export type NewHabit = Insertable<HabitsTable>;
export type HabitUpdate = Updateable<HabitsTable>;

export type HabitCheckin = Selectable<HabitCheckinsTable>;
export type NewHabitCheckin = Insertable<HabitCheckinsTable>;

export type Track = Selectable<TracksTable>;
export type TrackDay = Selectable<TrackDaysTable>;
