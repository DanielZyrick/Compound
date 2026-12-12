import type { CalendarDate, MoneyKind } from "@/lib/db/types";
import { monthRange } from "./summary";

// "Download CSV" on Money: a month's or a year's transactions as a file that
// Excel and Google Sheets open. Pure functions; the route is
// app/api/money/export/route.ts.

export type CsvRow = {
  occurredOn: CalendarDate;
  kind: MoneyKind;
  category: string;
  amountCents: number;
  note: string | null;
  goal: string | null;
};

/** Which transactions to export: from ?month=YYYY-MM or ?year=YYYY. */
export type ExportPeriod = { start: CalendarDate; end: CalendarDate; label: string };

export const CSV_HEADER = ["Date", "Type", "Category", "Amount", "Currency", "Note", "Goal"];

/**
 * The period asked for, or null if neither ?month nor ?year is a real one.
 * Years before 2000 or after 2999 aren't Compound years, so they're refused.
 */
export function exportPeriod(month: string | null, year: string | null): ExportPeriod | null {
  if (month !== null) {
    if (!/^2\d{3}-(0[1-9]|1[0-2])$/.test(month)) return null;
    return { ...monthRange(month), label: month };
  }
  if (year !== null) {
    if (!/^2\d{3}$/.test(year)) return null;
    return { start: `${year}-01-01`, end: `${year}-12-31`, label: year };
  }
  return null;
}

/** compound-money-2026-12.csv or compound-money-2026.csv */
export function csvFileName(period: ExportPeriod): string {
  return `compound-money-${period.label}.csv`;
}

/** 125050 cents → "1250.50", in whole numbers so there's no float rounding. */
export function centsToAmount(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * One cell. Text a spreadsheet would read as a formula (starting with =, +, -,
 * @, a tab or a carriage return) gets a leading apostrophe, so a note can never
 * run as one when the file is opened. Then commas, quotes and line breaks are
 * quoted the CSV way (RFC 4180).
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * The whole file: a header row, then one row per transaction, lines ended with
 * CRLF. It starts with a byte-order mark so Excel reads it as UTF-8 (₱, ñ).
 */
export function toCsv(rows: CsvRow[], currency: string): string {
  const lines = [CSV_HEADER.map(csvCell)];
  for (const row of rows) {
    lines.push([
      row.occurredOn,
      row.kind === "expense" ? "Expense" : "Income",
      csvCell(row.category),
      centsToAmount(row.amountCents),
      currency,
      csvCell(row.note ?? ""),
      csvCell(row.goal ?? ""),
    ]);
  }
  return "﻿" + lines.map((cells) => cells.join(",")).join("\r\n") + "\r\n";
}
