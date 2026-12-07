import { describe, expect, it } from "vitest";
import { pickYear, yearComparison, yearSummary, type YearRow } from "./year";

const row = (month: string, kind: "expense" | "income", cents: number, categoryId = "food"): YearRow => ({
  month,
  kind,
  categoryId,
  categoryName: categoryId[0].toUpperCase() + categoryId.slice(1),
  categoryIcon: "other",
  cents,
});

describe("yearSummary", () => {
  it("lays out twelve months, with the ones after today marked future", () => {
    const year = yearSummary([], 2026, "2026-03-15");
    expect(year.months.map((m) => m.month)).toEqual([
      "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06",
      "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
    ]);
    expect(year.months.filter((m) => !m.future).map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
  });

  it("adds up each month and the year, and what was left", () => {
    const year = yearSummary(
      [row("2026-01", "expense", 10_000), row("2026-01", "expense", 5_000, "rent"), row("2026-01", "income", 40_000, "salary"), row("2026-02", "expense", 50_000, "rent")],
      2026,
      "2026-12-08",
    );
    expect(year.months[0]).toMatchObject({ spent: 15_000, income: 40_000, left: 25_000 });
    expect(year.months[1]).toMatchObject({ spent: 50_000, income: 0, left: -50_000 });
    expect(year).toMatchObject({ spent: 65_000, income: 40_000, left: -25_000, scale: 50_000 });
  });

  it("averages spending over the months so far: all twelve for a past year", () => {
    expect(yearSummary([row("2026-01", "expense", 30_000)], 2026, "2026-03-01")).toMatchObject({ monthsSoFar: 3, averageSpent: 10_000 });
    expect(yearSummary([row("2025-01", "expense", 12_000)], 2025, "2026-03-01")).toMatchObject({ monthsSoFar: 12, averageSpent: 1_000 });
    // Rounded to the cent.
    expect(yearSummary([row("2026-01", "expense", 100)], 2026, "2026-03-01").averageSpent).toBe(33);
  });

  it("ranks the top five spending categories and adds up the rest", () => {
    const names = ["a", "b", "c", "d", "e", "f", "g"];
    const rows = names.map((n, i) => row("2026-05", "expense", (i + 1) * 1_000, n));
    const year = yearSummary([...rows, row("2026-05", "income", 99_000, "salary")], 2026, "2026-12-01");
    expect(year.top.map((c) => c.categoryId)).toEqual(["g", "f", "e", "d", "c"]);
    expect(year.otherCents).toBe(3_000); // a and b
    expect(year.top[0].share).toBeCloseTo(7 / 28);
  });

  it("adds a category's months together", () => {
    const year = yearSummary([row("2026-01", "expense", 1_000), row("2026-04", "expense", 2_000)], 2026, "2026-12-01");
    expect(year.top).toEqual([{ categoryId: "food", name: "Food", icon: "other", cents: 3_000, share: 1 }]);
  });

  it("finds the biggest month, or none when nothing was spent", () => {
    const year = yearSummary([row("2026-02", "expense", 1_000), row("2026-10", "expense", 9_000), row("2026-11", "income", 50_000)], 2026, "2026-12-01");
    expect(year.biggest).toEqual({ month: "2026-10", spent: 9_000 });
    expect(yearSummary([row("2026-11", "income", 50_000)], 2026, "2026-12-01").biggest).toBeNull();
    // A tie goes to the earlier month.
    expect(yearSummary([row("2026-03", "expense", 9_000), row("2026-10", "expense", 9_000)], 2026, "2026-12-01").biggest?.month).toBe("2026-03");
  });

  it("is all zeros for an empty year, and ignores rows from other years", () => {
    const year = yearSummary([row("2025-12", "expense", 5_000)], 2026, "2026-12-01");
    expect(year).toMatchObject({ spent: 0, income: 0, left: 0, averageSpent: 0, top: [], otherCents: 0, biggest: null, scale: 0 });
  });
});

describe("pickYear", () => {
  it("takes a year between the first transaction's and this one", () => {
    expect(pickYear("2025", 2024, 2026)).toBe(2025);
    expect(pickYear("2024", 2024, 2026)).toBe(2024);
  });

  it("falls back to this year for anything else", () => {
    expect(pickYear(undefined, 2024, 2026)).toBe(2026);
    expect(pickYear("2027", 2024, 2026)).toBe(2026);
    expect(pickYear("2023", 2024, 2026)).toBe(2026);
    expect(pickYear("26", 2024, 2026)).toBe(2026);
    expect(pickYear(["2025"], 2024, 2026)).toBe(2026);
  });
});

describe("yearComparison", () => {
  const last = (rows: YearRow[]) => yearSummary(rows, 2025, "2026-06-15");
  const now = (rows: YearRow[], today = "2026-06-15") => yearSummary(rows, 2026, today);

  it("compares whole months only: January to last month for this year", () => {
    const compared = yearComparison(
      now([row("2026-02", "expense", 30_000), row("2026-06", "expense", 99_000), row("2026-03", "income", 50_000, "salary")]),
      last([row("2025-02", "expense", 20_000), row("2025-06", "expense", 1_000), row("2025-09", "income", 80_000, "salary")]),
      "2026-06-15",
    )!;
    expect(compared).toEqual({
      label: "Jan–May 2025",
      months: 5,
      spent: { now: 30_000, then: 20_000, diff: 10_000 },
      income: { now: 50_000, then: 0, diff: 50_000 },
      left: { now: 20_000, then: -20_000, diff: 40_000 },
    });
  });

  it("compares all twelve months of a past year", () => {
    const previous = yearSummary([row("2024-12", "expense", 5_000)], 2024, "2026-06-15");
    const compared = yearComparison(yearSummary([row("2025-12", "expense", 4_000)], 2025, "2026-06-15"), previous, "2026-06-15")!;
    expect(compared).toMatchObject({ label: "2024", months: 12, spent: { diff: -1_000 } });
  });

  it("names a single month", () => {
    expect(yearComparison(now([], "2026-02-03"), last([row("2025-01", "expense", 1)]), "2026-02-03")?.label).toBe("Jan 2025");
  });

  it("is null in January, with no year before, or when the year before has nothing in those months", () => {
    expect(yearComparison(now([], "2026-01-20"), last([row("2025-01", "expense", 1_000)]), "2026-01-20")).toBeNull();
    expect(yearComparison(now([row("2026-02", "expense", 1_000)]), null, "2026-06-15")).toBeNull();
    expect(yearComparison(now([row("2026-02", "expense", 1_000)]), last([row("2025-10", "expense", 1_000)]), "2026-06-15")).toBeNull();
  });

  it("can be the same", () => {
    expect(yearComparison(now([row("2026-02", "expense", 1_000)]), last([row("2025-02", "expense", 1_000)]), "2026-06-15")?.spent.diff).toBe(0);
  });
});
