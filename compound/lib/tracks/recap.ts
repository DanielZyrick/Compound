import { daysBetween } from "@/lib/dates/calendar";
import type { CalendarDate } from "@/lib/db/types";

// A finished track's recap, shown at the top of its page. Worked out from what
// is already saved (answers, mistakes, reflections), never stored.

export type RecapInput = {
  type: "skill" | "reading" | "thinking";
  startDate: CalendarDate;
  /** The day the last day was done, in the user's timezone. */
  finishedOn: CalendarDate;
  totalDays: number;
  /** Whether each answered exercise's FIRST answer was right (null: not graded, e.g. demo mode). */
  firstAnswers: { isCorrect: boolean | null }[];
  /** The track's mistakes (collectMistakes), each fixed later, in practice, or not. */
  mistakes: { fixedLater: boolean; fixedInPractice: boolean }[];
  reflections: number;
};

export type Recap = {
  startDate: CalendarDate;
  finishedOn: CalendarDate;
  totalDays: number;
  /** Calendar days from the start to the finish, both counted. */
  tookDays: number;
  /** Lessons only (skill and thinking); null for reading tracks. */
  exercises: { answered: number; rightFirstTime: number; mistakes: number; fixed: number } | null;
  /** Reading only; null for lesson tracks. */
  reflections: number | null;
};

export function trackRecap(input: RecapInput): Recap {
  // A track can be finished before its start date (own pace); never show 0 or less.
  const tookDays = Math.max(1, daysBetween(input.startDate, input.finishedOn) + 1);
  const base = { startDate: input.startDate, finishedOn: input.finishedOn, totalDays: input.totalDays, tookDays };
  if (input.type === "reading") return { ...base, exercises: null, reflections: input.reflections };

  const mistakes = input.mistakes.length;
  // A mistake is a graded first answer that was wrong, re-graded on read (a
  // look-alike choice counts as right), so the right ones are the graded
  // answers that aren't mistakes, not the answers saved as right.
  const graded = input.firstAnswers.filter((a) => a.isCorrect !== null).length;
  return {
    ...base,
    exercises: {
      answered: input.firstAnswers.length,
      rightFirstTime: Math.max(0, graded - mistakes),
      mistakes,
      fixed: input.mistakes.filter((m) => m.fixedLater || m.fixedInPractice).length,
    },
    reflections: null,
  };
}
