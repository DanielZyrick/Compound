import { describe, expect, it } from "vitest";
import { centsToAmount, csvCell, csvFileName, exportPeriod, toCsv, type CsvRow } from "./csv";

const row = (over: Partial<CsvRow> = {}): CsvRow => ({
  occurredOn: "2026-12-05",
  kind: "expense",
  category: "Food",
  amountCents: 125050,
  note: null,
  goal: null,
  ...over,
});

describe("centsToAmount", () => {
  it("writes cents as a plain number with two decimals", () => {
    expect(centsToAmount(125050)).toBe("1250.50");
    expect(centsToAmount(5)).toBe("0.05");
    expect(centsToAmount(100)).toBe("1.00");
    expect(centsToAmount(1_000_000_000)).toBe("10000000.00");
    expect(centsToAmount(-250)).toBe("-2.50");
  });
});

describe("csvCell", () => {
  it("leaves plain text alone", () => {
    expect(csvCell("Lunch with Ana")).toBe("Lunch with Ana");
    expect(csvCell("")).toBe("");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("Rice, eggs")).toBe('"Rice, eggs"');
    expect(csvCell('The "good" one')).toBe('"The ""good"" one"');
    expect(csvCell("Line one\nLine two")).toBe('"Line one\nLine two"');
  });

  it("stops text from running as a formula in a spreadsheet", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+63 917")).toBe("'+63 917");
    expect(csvCell("-5 refund")).toBe("'-5 refund");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\t=cmd")).toBe("'\t=cmd");
    // Both at once: the apostrophe goes inside the quotes.
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
    // Only at the start.
    expect(csvCell("1+1=2")).toBe("1+1=2");
  });
});

describe("toCsv", () => {
  it("writes a header and one row per transaction, Excel-ready", () => {
    const csv = toCsv(
      [
        row({ note: "Rice, eggs" }),
        row({ occurredOn: "2026-12-15", kind: "income", category: "Salary", amountCents: 3_000_000, goal: "Emergency fund" }),
      ],
      "PHP",
    );
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "Date,Type,Category,Amount,Currency,Note,Goal",
      '2026-12-05,Expense,Food,1250.50,PHP,"Rice, eggs",',
      "2026-12-15,Income,Salary,30000.00,PHP,,Emergency fund",
      "",
    ]);
  });

  it("is just the header when there's nothing in the period", () => {
    expect(toCsv([], "USD")).toBe("﻿Date,Type,Category,Amount,Currency,Note,Goal\r\n");
  });

  it("keeps a category or goal name from running as a formula too", () => {
    const csv = toCsv([row({ category: "=Bills", goal: "+Savings" })], "PHP");
    expect(csv).toContain(",'=Bills,1250.50,PHP,,'+Savings\r\n");
  });
});

describe("exportPeriod", () => {
  it("takes a month", () => {
    expect(exportPeriod("2026-02", null)).toEqual({ start: "2026-02-01", end: "2026-02-28", label: "2026-02" });
    expect(exportPeriod("2028-02", null)).toEqual({ start: "2028-02-01", end: "2028-02-29", label: "2028-02" });
  });

  it("takes a year", () => {
    expect(exportPeriod(null, "2026")).toEqual({ start: "2026-01-01", end: "2026-12-31", label: "2026" });
  });

  it("prefers the month when both are given", () => {
    expect(exportPeriod("2026-03", "2025")?.label).toBe("2026-03");
  });

  it("refuses anything else", () => {
    for (const month of ["2026-13", "2026-00", "2026-1", "26-01", "1999-12", "2026-01-01", ""]) {
      expect(exportPeriod(month, null)).toBeNull();
    }
    for (const year of ["1999", "3000", "26", "2026-01", "abcd", ""]) {
      expect(exportPeriod(null, year)).toBeNull();
    }
    expect(exportPeriod(null, null)).toBeNull();
  });
});

describe("csvFileName", () => {
  it("names the file after the period", () => {
    expect(csvFileName(exportPeriod("2026-12", null)!)).toBe("compound-money-2026-12.csv");
    expect(csvFileName(exportPeriod(null, "2026")!)).toBe("compound-money-2026.csv");
  });
});
