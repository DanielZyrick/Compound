import { formatMoney } from "@/lib/money/amount";
import { change } from "./week";

// The line under each review tile: how it compares with the period before,
// named by `versus` ("the week before", "this point last month"...). Nothing
// when both are 0: "Same as the year before" says nothing there.

/** "+3 on the week before", "−2 on …", "Same as …", or null when both are 0. */
export function countNote(now: number, before: number, versus: string): string | null {
  if (now === 0 && before === 0) return null;
  const { direction, amount } = change(now, before);
  if (direction === "same") return `Same as ${versus}`;
  return `${direction === "up" ? "+" : "−"}${amount} on ${versus}`;
}

/** Spending isn't good or bad by itself, so it reads as more or less, never as a win. Null when both are 0. */
export function moneyNote(now: number, before: number, versus: string, currency: string): string | null {
  if (now === 0 && before === 0) return null;
  const { direction, amount } = change(now, before);
  if (direction === "same") return `Same as ${versus}`;
  return `${formatMoney(amount, currency)} ${direction === "up" ? "more" : "less"} than ${versus}`;
}
