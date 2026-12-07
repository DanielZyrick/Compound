import Link from "next/link";
import { Repeat } from "lucide-react";
import { getRecurring, recurringAddedIn, recurringAddedToday } from "@/lib/money/queries";
import { monthList, todayMoneyCard } from "@/lib/money/recurring";
import { monthOf } from "@/lib/money/summary";
import { RepeatingRows } from "../money/repeating-this-month";

/**
 * "Money to add": repeating bills and income that are due and not added yet,
 * with the same Add as on Money. What was added today stays, marked added,
 * until tomorrow. Streamed in its own Suspense, so it never holds up Today.
 */
export async function MoneyDueCard({
  user,
  today,
}: {
  user: { id: string; timezone: string; currency: string };
  today: string;
}) {
  const month = monthOf(today);
  const [recurring, added, addedToday] = await Promise.all([
    getRecurring(user.id),
    recurringAddedIn(user.id, month),
    recurringAddedToday(user.id, user.timezone, today),
  ]);
  const card = todayMoneyCard(monthList(recurring, added, month, today), addedToday);
  if (!card) return null;

  return (
    <section aria-labelledby="today-money-due" className="rounded-2xl border p-5 shadow-card">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="today-money-due" className="flex items-center gap-2 font-semibold">
          <Repeat className="size-4 text-primary" aria-hidden />
          Money to add
        </h2>
        <Link
          href="/money"
          className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {card.due > card.items.filter((i) => i.state === "due").length ? `See all ${card.due}` : "Money"}
        </Link>
      </div>
      <RepeatingRows items={card.items} currency={user.currency} today={today} />
    </section>
  );
}
