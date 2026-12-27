// Snooze on something due today or overdue (a to-do on Notes, a follow-up on
// Today): the choices in the menu (components/snooze-menu.tsx) and how many days
// from the user's today each one moves it to.

export const SNOOZE_CHOICES = ["tomorrow", "week"] as const;
export type SnoozeUntil = (typeof SNOOZE_CHOICES)[number];

export const SNOOZE_DAYS: Record<SnoozeUntil, number> = { tomorrow: 1, week: 7 };
