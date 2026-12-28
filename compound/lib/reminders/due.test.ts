import { describe, expect, it } from "vitest";
import {
  hourLabel,
  isPaused,
  isWeekDay,
  lastReminderLine,
  localHour,
  markDoneFor,
  monthMessage,
  pauseRefusal,
  REMINDER_HOURS,
  reminderDue,
  reminderMessage,
  reminderUrl,
  TEST_REMINDER,
  testReminder,
  weekMessage,
  yearMessage,
} from "./due";

// 2026-12-10 12:30 UTC is 8:30 PM the same day in Manila (UTC+8).
const at = (iso: string) => new Date(iso);
const manila = (reminderHour: number | null, remindedOn: string | null = null, resumeOn: string | null = null) => ({
  timezone: "Asia/Manila",
  reminderHour,
  remindedOn,
  resumeOn,
});

describe("localHour", () => {
  it("reads the hour in the user's timezone, 0 to 23", () => {
    expect(localHour("Asia/Manila", at("2026-12-10T12:30:00Z"))).toBe(20);
    expect(localHour("Asia/Manila", at("2026-12-10T16:00:00Z"))).toBe(0); // midnight is 0, not 24
    expect(localHour("America/New_York", at("2026-12-10T12:30:00Z"))).toBe(7);
  });
});

describe("reminderDue", () => {
  it("is due from the chosen hour, for today's local date", () => {
    expect(reminderDue(manila(20), at("2026-12-10T12:00:00Z"))).toBe("2026-12-10");
    expect(reminderDue(manila(20), at("2026-12-10T12:59:00Z"))).toBe("2026-12-10");
  });

  it("isn't due before the hour", () => {
    expect(reminderDue(manila(20), at("2026-12-10T11:59:00Z"))).toBeNull();
  });

  it("still goes out if the check runs late, but not hours later", () => {
    expect(reminderDue(manila(20), at("2026-12-10T14:30:00Z"))).toBe("2026-12-10"); // 10:30 PM
    expect(reminderDue(manila(20), at("2026-12-10T15:00:00Z"))).toBeNull(); // 11 PM
  });

  it("is sent once a day", () => {
    expect(reminderDue(manila(20, "2026-12-10"), at("2026-12-10T12:30:00Z"))).toBeNull();
    expect(reminderDue(manila(20, "2026-12-09"), at("2026-12-10T12:30:00Z"))).toBe("2026-12-10");
  });

  it("uses the local date, not the server's: 6 AM in Manila is still the day before in UTC", () => {
    expect(reminderDue(manila(6), at("2026-12-09T22:15:00Z"))).toBe("2026-12-10");
  });

  it("isn't due while paused, and is again on the day reminders start again", () => {
    expect(reminderDue(manila(20, null, "2026-12-11"), at("2026-12-10T12:30:00Z"))).toBeNull();
    expect(reminderDue(manila(20, null, "2026-12-10"), at("2026-12-10T12:30:00Z"))).toBe("2026-12-10");
    expect(reminderDue(manila(20, null, "2026-11-30"), at("2026-12-10T12:30:00Z"))).toBe("2026-12-10"); // a pause long over
  });

  it("goes by the user's date when paused: 6 AM in Manila on the resume day is the day before in UTC", () => {
    expect(reminderDue(manila(6, null, "2026-12-10"), at("2026-12-09T22:15:00Z"))).toBe("2026-12-10");
  });

  it("never runs past midnight into the next day", () => {
    // 11 PM reminder; at 12:30 AM the hour (0) is before 23 on the new day.
    expect(reminderDue(manila(23), at("2026-12-10T16:30:00Z"))).toBeNull();
  });

  it("is off when no hour is set", () => {
    expect(reminderDue(manila(null), at("2026-12-10T12:30:00Z"))).toBeNull();
  });
});

describe("reminderMessage", () => {
  const habit = (name: string, doneToday = false, dueToday = true) => ({ name, doneToday, dueToday });
  const none = { names: [], total: 0 };
  const habitsOnly = (habits: ReturnType<typeof habit>[]) => reminderMessage({ habits, followUps: none, dueNotes: none });

  it("lists the habits still to do", () => {
    expect(habitsOnly([habit("Read"), habit("Gym", true)])).toEqual({ title: "1 habit left today", body: "Read" });
    expect(habitsOnly([habit("Read"), habit("Gym")])).toEqual({ title: "2 habits left today", body: "Read and Gym" });
    expect(habitsOnly([habit("Read"), habit("Gym"), habit("Pray")])?.body).toBe("Read, Gym and Pray");
  });

  it("names three and counts the rest", () => {
    const five = ["A", "B", "C", "D", "E"].map((n) => habit(n));
    expect(habitsOnly(five)).toEqual({ title: "5 habits left today", body: "A, B, C and 2 more" });
  });

  it("leaves out a weekly habit whose week is done", () => {
    expect(habitsOnly([habit("Gym", false, false), habit("Read")])?.body).toBe("Read");
  });

  it("adds follow-ups and to-dos due, counted in the title and named in the body", () => {
    expect(
      reminderMessage({
        habits: [habit("Read"), habit("Gym")],
        followUps: { names: ["Ana"], total: 1 },
        dueNotes: { names: ["Pay rent", "Call the bank"], total: 2 },
      }),
    ).toEqual({
      title: "2 habits left, 1 follow-up and 2 to-dos due today",
      body: "Read and Gym · Follow up with Ana · To-do: Pay rent and Call the bank",
    });
  });

  it("still reminds when habits are done but a follow-up or to-do is due", () => {
    expect(reminderMessage({ habits: [habit("Read", true)], followUps: { names: ["Ana", "Ben"], total: 2 }, dueNotes: none })).toEqual({
      title: "2 follow-ups today",
      body: "Follow up with Ana and Ben",
    });
    expect(reminderMessage({ habits: [], followUps: none, dueNotes: { names: ["Pay rent"], total: 1 } })).toEqual({
      title: "1 to-do due today",
      body: "To-do: Pay rent",
    });
  });

  it("counts follow-ups beyond the names it was given", () => {
    const message = reminderMessage({ habits: [], followUps: { names: ["Ana", "Ben", "Cy"], total: 5 }, dueNotes: none });
    expect(message?.body).toBe("Follow up with Ana, Ben, Cy and 2 more");
  });

  it("sends nothing when everything is done", () => {
    expect(habitsOnly([habit("Read", true)])).toBeNull();
    expect(habitsOnly([])).toBeNull();
  });
});

describe("isWeekDay", () => {
  it("is Sunday only", () => {
    expect(isWeekDay("2026-12-13")).toBe(true); // Sunday
    expect(isWeekDay("2026-12-12")).toBe(false); // Saturday
    expect(isWeekDay("2026-12-14")).toBe(false); // Monday
  });
});

describe("weekMessage", () => {
  const sentence = "You showed up 5 of 7 days, did 4 lessons.";

  it("is the week's sentence, opening Week in review", () => {
    expect(weekMessage(sentence, null)).toEqual({ title: "Your week so far", body: sentence, url: "/review" });
  });

  it("adds what's still left today", () => {
    const left = { title: "2 habits left and 1 follow-up today", body: "Read and Gym · Follow up with Ana" };
    expect(weekMessage(sentence, left).body).toBe(`${sentence} Still today: 2 habits left and 1 follow-up.`);
  });
});

describe("monthMessage", () => {
  const sentence = "You showed up 24 of 30 days, finished 6 goal steps and did 12 lessons.";

  it("is last month's sentence, named, opening that month's review", () => {
    expect(monthMessage("2026-11", sentence, null)).toEqual({
      title: "November, looking back",
      body: sentence,
      url: "/review/month?month=2026-11",
    });
    expect(monthMessage("2025-12", sentence, null).title).toBe("December, looking back");
  });

  it("adds what's still left today", () => {
    const left = { title: "1 habit left today", body: "Read" };
    expect(monthMessage("2026-11", sentence, left).body).toBe(`${sentence} Still today: 1 habit left.`);
  });
});

describe("hourLabel", () => {
  it("reads like a clock", () => {
    expect(hourLabel(5)).toBe("5 AM");
    expect(hourLabel(12)).toBe("12 PM");
    expect(hourLabel(20)).toBe("8 PM");
    expect(hourLabel(0)).toBe("12 AM");
  });

  it("offers 5 AM to 11 PM", () => {
    expect(REMINDER_HOURS[0]).toBe(5);
    expect(REMINDER_HOURS.at(-1)).toBe(23);
  });
});

describe("lastReminderLine", () => {
  const today = "2026-12-28";

  it("says today, yesterday, or the day it was sent", () => {
    expect(lastReminderLine("2026-12-28", today)).toBe("Last reminder: today.");
    expect(lastReminderLine("2026-12-27", today)).toBe("Last reminder: yesterday.");
    expect(lastReminderLine("2026-12-22", today)).toBe("Last reminder: Tue, Dec 22.");
  });

  it("adds the year for one sent last year, and says when none has been sent", () => {
    expect(lastReminderLine("2025-12-30", "2026-01-02")).toBe("Last reminder: Tue, Dec 30, 2025.");
    expect(lastReminderLine(null, today)).toBe("No reminder sent yet.");
  });
});

describe("reminderUrl", () => {
  const none = { names: [], total: 0 };
  const rent = { names: ["Pay rent"], total: 1 };
  const read = (done: boolean, due = true) => ({ name: "Read", dueToday: due, doneToday: done });

  it("opens the Due view when to-dos are all that's left", () => {
    expect(reminderUrl({ habits: [], followUps: none, dueNotes: rent })).toBe("/notes?filter=due");
    // A habit done, or not due today, isn't left.
    expect(reminderUrl({ habits: [read(true), read(false, false)], followUps: none, dueNotes: rent })).toBe("/notes?filter=due");
  });

  it("opens Today when a habit or a follow-up is left too, or nothing is", () => {
    expect(reminderUrl({ habits: [read(false)], followUps: none, dueNotes: rent })).toBe("/today");
    expect(reminderUrl({ habits: [], followUps: { names: ["Ana"], total: 1 }, dueNotes: rent })).toBe("/today");
    expect(reminderUrl({ habits: [read(false)], followUps: none, dueNotes: none })).toBe("/today");
    expect(reminderUrl({ habits: [], followUps: none, dueNotes: none })).toBe("/today");
  });
});

describe("markDoneFor", () => {
  const habit = (id: string, name: string, { done = false, due = true, trackId = null as string | null } = {}) => ({
    id,
    name,
    doneToday: done,
    dueToday: due,
    trackId,
  });
  const none = { names: [], total: 0 };
  const day = "2026-12-12" as const;

  it("offers the button when exactly one habit is left", () => {
    expect(markDoneFor({ habits: [habit("h1", "Gym"), habit("h2", "Read", { done: true })], followUps: none, dueNotes: none }, day)).toEqual({
      habitId: "h1",
      name: "Gym",
      date: day,
      then: null,
    });
  });

  it("says what's still left once it's ticked", () => {
    const markDone = markDoneFor(
      { habits: [habit("h1", "Gym")], followUps: { names: ["Ana"], total: 1 }, dueNotes: { names: ["Pay rent"], total: 1 } },
      day,
    );
    expect(markDone?.then).toEqual({
      title: "1 follow-up and 1 to-do due today",
      body: "Follow up with Ana · To-do: Pay rent",
      url: "/today",
    });
  });

  it("opens the Due view once it's ticked when to-dos are all that's left", () => {
    const markDone = markDoneFor({ habits: [habit("h1", "Gym")], followUps: none, dueNotes: { names: ["Pay rent"], total: 1 } }, day);
    expect(markDone?.then).toEqual({ title: "1 to-do due today", body: "To-do: Pay rent", url: "/notes?filter=due" });
  });

  it("doesn't offer it with two habits left, none left, or for a track's habit", () => {
    expect(markDoneFor({ habits: [habit("h1", "Gym"), habit("h2", "Read")], followUps: none, dueNotes: none }, day)).toBeNull();
    expect(markDoneFor({ habits: [habit("h1", "Gym", { done: true })], followUps: { names: ["Ana"], total: 1 }, dueNotes: none }, day)).toBeNull();
    expect(markDoneFor({ habits: [habit("h1", "Learn: Python", { trackId: "t1" })], followUps: none, dueNotes: none }, day)).toBeNull();
  });

  it("ignores habits that aren't due today", () => {
    expect(markDoneFor({ habits: [habit("h1", "Gym"), habit("h2", "Swim", { due: false })], followUps: none, dueNotes: none }, day)?.name).toBe("Gym");
  });
});

describe("yearMessage", () => {
  const sentence = "You showed up 212 of 365 days, finished 48 goal steps and did 60 lessons.";

  it("is last year's sentence, named, opening that year's review", () => {
    expect(yearMessage(2026, sentence, null)).toEqual({ title: "2026, looking back", body: sentence, url: "/review/year?year=2026" });
  });

  it("adds what's still left today", () => {
    const left = { title: "2 habits left today", body: "Read and Gym" };
    expect(yearMessage(2026, sentence, left).body).toBe(`${sentence} Still today: 2 habits left.`);
  });
});

describe("testReminder", () => {
  it("sends today's reminder, Mark done included, and says which", () => {
    const today = {
      title: "1 habit left today",
      body: "Read",
      url: "/today",
      markDone: { habitId: "h1", name: "Read", date: "2026-12-10", then: null },
    };
    expect(testReminder(today)).toEqual({
      message: today,
      notice: "Sent today's reminder, “1 habit left today”. It should appear in a few seconds.",
    });
  });

  it("sends the fixed test when nothing would be sent today", () => {
    expect(testReminder(null)).toEqual({
      message: TEST_REMINDER,
      notice: "Nothing's left today, so a test was sent. It should appear in a few seconds.",
    });
    expect(TEST_REMINDER.url).toBe("/settings");
  });
});

describe("isPaused", () => {
  it("is paused before the day reminders start again, not on it or after", () => {
    expect(isPaused("2026-12-11", "2026-12-10")).toBe(true);
    expect(isPaused("2026-12-11", "2026-12-11")).toBe(false);
    expect(isPaused("2026-12-11", "2026-12-12")).toBe(false);
  });

  it("isn't paused without a date", () => {
    expect(isPaused(null, "2026-12-10")).toBe(false);
  });

  it("compares across months and years", () => {
    expect(isPaused("2027-01-03", "2026-12-31")).toBe(true);
  });
});

describe("pauseRefusal", () => {
  it("takes tomorrow up to 90 days ahead", () => {
    expect(pauseRefusal("2026-12-11", "2026-12-10")).toBeNull();
    expect(pauseRefusal("2027-03-10", "2026-12-10")).toBeNull(); // 90 days
  });

  it("refuses today and earlier", () => {
    expect(pauseRefusal("2026-12-10", "2026-12-10")).toBe("Choose a day after today.");
    expect(pauseRefusal("2026-12-01", "2026-12-10")).toBe("Choose a day after today.");
  });

  it("refuses more than 90 days ahead", () => {
    expect(pauseRefusal("2027-03-11", "2026-12-10")).toBe("Reminders can be paused for up to 90 days.");
  });
});
