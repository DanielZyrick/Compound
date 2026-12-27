import { describe, expect, it } from "vitest";
import { nextDue, repeatDayFor } from "./repeat";

describe("nextDue", () => {
  it("moves a daily to-do to the next day", () => {
    expect(nextDue({ repeat: "daily", repeatDay: null, dueOn: "2026-12-10" }, "2026-12-10")).toBe("2026-12-11");
  });

  it("keeps a weekly to-do on its weekday", () => {
    // Saturday Dec 12 → Saturday Dec 19
    expect(nextDue({ repeat: "weekly", repeatDay: null, dueOn: "2026-12-12" }, "2026-12-12")).toBe("2026-12-19");
  });

  it("keeps a monthly to-do on its date, across the year", () => {
    expect(nextDue({ repeat: "monthly", repeatDay: 1, dueOn: "2026-12-01" }, "2026-12-01")).toBe("2027-01-01");
  });

  it("puts the 31st on a shorter month's last day, then back on the 31st", () => {
    expect(nextDue({ repeat: "monthly", repeatDay: 31, dueOn: "2027-01-31" }, "2027-01-31")).toBe("2027-02-28");
    expect(nextDue({ repeat: "monthly", repeatDay: 31, dueOn: "2027-02-28" }, "2027-02-28")).toBe("2027-03-31");
    expect(nextDue({ repeat: "monthly", repeatDay: 30, dueOn: "2028-01-30" }, "2028-01-30")).toBe("2028-02-29"); // leap year
  });

  it("moves on from the due date, not the day it was ticked: rent paid early is still due on the 1st", () => {
    expect(nextDue({ repeat: "monthly", repeatDay: 1, dueOn: "2027-01-01" }, "2026-12-28")).toBe("2027-02-01");
    expect(nextDue({ repeat: "weekly", repeatDay: null, dueOn: "2026-12-19" }, "2026-12-15")).toBe("2026-12-26");
  });

  it("lands after today when it was ticked late: weeks behind comes back once, next time", () => {
    // Weekly on Saturdays, due Nov 28, ticked Wednesday Dec 16 → Saturday Dec 19.
    expect(nextDue({ repeat: "weekly", repeatDay: null, dueOn: "2026-11-28" }, "2026-12-16")).toBe("2026-12-19");
    // A Saturday ticked on a Saturday it would have been due: the next Saturday, not today.
    expect(nextDue({ repeat: "weekly", repeatDay: null, dueOn: "2026-11-28" }, "2026-12-19")).toBe("2026-12-26");
    expect(nextDue({ repeat: "daily", repeatDay: null, dueOn: "2026-12-01" }, "2026-12-10")).toBe("2026-12-11");
    expect(nextDue({ repeat: "monthly", repeatDay: 5, dueOn: "2026-09-05" }, "2026-12-10")).toBe("2027-01-05");
  });

  it("keeps a snoozed weekly to-do on its weekday: Saturday's chore snoozed to Sunday is next due the Saturday after", () => {
    // Saturday Dec 26 snoozed to Sunday Dec 27 (tomorrow), ticked that day.
    expect(nextDue({ repeat: "weekly", repeatDay: 6, dueOn: "2026-12-27" }, "2026-12-27")).toBe("2027-01-02");
    // Snoozed a week, to Sunday Jan 3: the Saturday after, not the Sunday.
    expect(nextDue({ repeat: "weekly", repeatDay: 6, dueOn: "2027-01-03" }, "2027-01-03")).toBe("2027-01-09");
  });

  it("keeps a snoozed monthly to-do on its day, even when the snooze crosses into the next month", () => {
    // Due the 1st, snoozed to the 2nd: next due the 1st of next month.
    expect(nextDue({ repeat: "monthly", repeatDay: 1, dueOn: "2027-01-02" }, "2027-01-02")).toBe("2027-02-01");
    // December's 31st snoozed a week, to Jan 7: January's 31st is still next, not February's.
    expect(nextDue({ repeat: "monthly", repeatDay: 31, dueOn: "2027-01-07" }, "2027-01-07")).toBe("2027-01-31");
  });

  it("moves a snoozed daily to-do to the day after its new date", () => {
    expect(nextDue({ repeat: "daily", repeatDay: null, dueOn: "2026-12-28" }, "2026-12-27")).toBe("2026-12-29");
  });

  it("uses the due date's day when a monthly to-do has no day saved", () => {
    expect(nextDue({ repeat: "monthly", repeatDay: null, dueOn: "2026-12-15" }, "2026-12-15")).toBe("2027-01-15");
  });
});

describe("repeatDayFor", () => {
  it("keeps the day of the month for monthly to-dos, and the weekday (Monday 1 to Sunday 7) for weekly ones", () => {
    expect(repeatDayFor("monthly", "2027-01-31")).toBe(31);
    expect(repeatDayFor("weekly", "2027-01-31")).toBe(7); // a Sunday
    expect(repeatDayFor("weekly", "2027-01-25")).toBe(1); // a Monday
    expect(repeatDayFor("daily", "2027-01-31")).toBeNull();
    expect(repeatDayFor(null, "2027-01-31")).toBeNull();
    expect(repeatDayFor("monthly", null)).toBeNull();
  });
});
