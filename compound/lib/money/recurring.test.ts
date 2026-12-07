import { describe, expect, it } from "vitest";
import { addedOn, describeSchedule, dueDateIn, monthList, ordinal, recurringState, todayMoneyCard } from "./recurring";

describe("dueDateIn", () => {
  it("uses the rule's day", () => {
    expect(dueDateIn(5, "2026-12")).toBe("2026-12-05");
    expect(dueDateIn(31, "2026-12")).toBe("2026-12-31");
  });

  it("falls on the last day in shorter months", () => {
    expect(dueDateIn(31, "2026-11")).toBe("2026-11-30");
    expect(dueDateIn(30, "2027-02")).toBe("2027-02-28");
    expect(dueDateIn(29, "2028-02")).toBe("2028-02-29"); // leap year
    expect(dueDateIn(31, "2028-02")).toBe("2028-02-29");
  });
});

describe("recurringState", () => {
  const rent = { dayOfMonth: 5, startsOn: "2026-10-05" };

  it("is due once its day has come, and stays due for the rest of the month", () => {
    expect(recurringState(rent, "2026-12", "2026-12-05", false)).toBe("due");
    expect(recurringState(rent, "2026-12", "2026-12-20", false)).toBe("due");
  });

  it("is coming up before its day", () => {
    expect(recurringState(rent, "2026-12", "2026-12-04", false)).toBe("upcoming");
  });

  it("is added once added, whatever the day", () => {
    expect(recurringState(rent, "2026-12", "2026-12-02", true)).toBe("added");
    expect(recurringState(rent, "2026-12", "2026-12-20", true)).toBe("added");
  });

  it("isn't shown before the month it started in", () => {
    expect(recurringState(rent, "2026-09", "2026-12-20", false)).toBeNull();
    // From its first month on, it is.
    expect(recurringState(rent, "2026-10", "2026-12-20", true)).toBe("added");
  });

  it("is due on the last day of a short month for a day the month doesn't have", () => {
    const bill = { dayOfMonth: 31, startsOn: "2026-10-31" };
    expect(recurringState(bill, "2026-11", "2026-11-29", false)).toBe("upcoming");
    expect(recurringState(bill, "2026-11", "2026-11-30", false)).toBe("due");
  });
});

describe("ordinal and describeSchedule", () => {
  it("writes ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st",
    ]);
  });

  it("says when a day falls back to the last day", () => {
    expect(describeSchedule(5)).toBe("Every month on the 5th");
    expect(describeSchedule(28)).toBe("Every month on the 28th");
    expect(describeSchedule(30)).toBe("Every month on the 30th (or the last day)");
  });
});

describe("monthList", () => {
  const rule = (id: string, dayOfMonth: number, startsOn = "2026-10-01") => ({ id, dayOfMonth, startsOn });

  it("puts what's due first, then what's coming up, then what's added, each by day", () => {
    const list = monthList(
      [rule("salary", 15), rule("rent", 5), rule("phone", 20), rule("gym", 1), rule("water", 2)],
      new Set(["gym"]),
      "2026-12",
      "2026-12-10",
    );
    expect(list.map((i) => [i.id, i.state, i.dueOn])).toEqual([
      ["water", "due", "2026-12-02"],
      ["rent", "due", "2026-12-05"],
      ["salary", "upcoming", "2026-12-15"],
      ["phone", "upcoming", "2026-12-20"],
      ["gym", "added", "2026-12-01"],
    ]);
  });

  it("leaves out items that start after the month, and keeps their other fields", () => {
    const list = monthList([{ ...rule("new", 5, "2027-01-05"), note: "x" }, { ...rule("old", 5), note: "Rent" }], new Set(), "2026-12", "2026-12-10");
    expect(list).toEqual([{ id: "old", dayOfMonth: 5, startsOn: "2026-10-01", note: "Rent", state: "due", dueOn: "2026-12-05" }]);
  });
});

describe("addedOn", () => {
  it("is the due date once it has come, or today when added early", () => {
    expect(addedOn("2026-12-05", "2026-12-10")).toBe("2026-12-05");
    expect(addedOn("2026-12-05", "2026-12-05")).toBe("2026-12-05");
    expect(addedOn("2026-12-20", "2026-12-10")).toBe("2026-12-10");
  });
});

describe("todayMoneyCard", () => {
  const item = (id: string, state: "due" | "upcoming" | "added") => ({ id, state });

  it("lists what's due (up to the limit), then what was added today", () => {
    const list = [item("a", "due"), item("b", "due"), item("c", "due"), item("d", "due"), item("e", "upcoming"), item("f", "added"), item("g", "added")];
    const card = todayMoneyCard(list, new Set(["g"]));
    expect(card).toEqual({ items: [item("a", "due"), item("b", "due"), item("c", "due"), item("g", "added")], due: 4 });
  });

  it("keeps the card for what was added today, so the result shows until tomorrow", () => {
    expect(todayMoneyCard([item("a", "added"), item("b", "upcoming")], new Set(["a"]))).toEqual({ items: [item("a", "added")], due: 0 });
  });

  it("is hidden with nothing due and nothing added today", () => {
    expect(todayMoneyCard([item("a", "upcoming"), item("b", "added")], new Set())).toBeNull();
    expect(todayMoneyCard([], new Set())).toBeNull();
  });
});
