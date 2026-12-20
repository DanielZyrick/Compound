import { formatMoney } from "@/lib/money/amount";
import type { MoneyPeriod } from "@/lib/review/month";

/**
 * What came in, went out and was left, then the same for the period before,
 * named by `previousLabel` ("October", "By this point in 2025"...). Shown only
 * when something came in. A null label leaves the period before out (there was none).
 */
export function MoneyLines({
  money,
  previousLabel,
  currency,
}: {
  money: { current: MoneyPeriod; previous: MoneyPeriod };
  previousLabel: string | null;
  currency: string;
}) {
  const { current, previous } = money;
  const amount = (cents: number) => formatMoney(cents, currency);
  return (
    <div className="mt-2 text-sm">
      <p>
        Earned {amount(current.earnedCents)} · Spent {amount(current.spentCents)} ·{" "}
        {current.savedCents >= 0
          ? `Saved ${amount(current.savedCents)} (${percent(current)} of income)`
          : `${amount(-current.savedCents)} more than you earned`}
      </p>
      {previousLabel !== null && previous.earnedCents > 0 && (
        <p className="text-muted-foreground">
          {previousLabel}:{" "}
          {previous.savedCents >= 0
            ? `saved ${amount(previous.savedCents)} (${percent(previous)})`
            : `spent ${amount(-previous.savedCents)} more than came in`}
        </p>
      )}
    </div>
  );
}

/** The share of income saved, as a whole percentage: "28%". */
function percent(period: MoneyPeriod): string {
  return `${Math.round((period.savedShare ?? 0) * 100)}%`;
}
