"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { CategoryIcon } from "@/components/money/category-icon";
import { Button } from "@/components/ui/button";
import { formatShortDate } from "@/lib/dates/calendar";
import { formatMoney } from "@/lib/money/amount";
import type { RecurringItem } from "@/lib/money/queries";
import type { MonthItem } from "@/lib/money/recurring";
import { cn } from "@/lib/utils";
import { addRecurring } from "./actions";

/**
 * On Money, for the current month: each repeating item, due (Add), coming
 * up (Add now, dated today), or already added. Nothing is added on its own.
 */
export function RepeatingThisMonth({
  items,
  currency,
  today,
}: {
  items: MonthItem<RecurringItem>[];
  currency: string;
  today: string;
}) {
  const toAdd = items.filter((i) => i.state === "due").length;
  return (
    <section aria-labelledby="repeating-heading" className="rounded-2xl border p-5 shadow-card">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="repeating-heading" className="font-semibold">
          Repeating this month
        </h2>
        <span className="text-sm text-muted-foreground">{toAdd > 0 ? `${toAdd} to add` : "All caught up"}</span>
      </div>
      <RepeatingRows items={items} currency={currency} today={today} />
    </section>
  );
}

/**
 * Repeating items with their Add buttons, then what adding one said (an
 * error, or what's left of a budget). Shared by Money and Today's card.
 */
export function RepeatingRows({
  items,
  currency,
  today,
}: {
  items: MonthItem<RecurringItem>[];
  currency: string;
  today: string;
}) {
  const [errors, setErrors] = useState<string[]>([]);
  const [budget, setBudget] = useState<{ text: string; over: boolean } | null>(null);

  function onAdded(result: Awaited<ReturnType<typeof addRecurring>>) {
    setErrors(result.errors);
    setBudget(result.budget ?? null);
  }

  return (
    <>
      <ul className="flex flex-col divide-y">
        {items.map((item) => (
          <Row key={item.id} item={item} currency={currency} today={today} onAdded={onAdded} />
        ))}
      </ul>
      {errors.length > 0 && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {errors.join(" ")}
        </p>
      )}
      {budget && (
        <p role="status" className={cn("mt-2 text-sm", budget.over ? "font-medium text-destructive" : "text-muted-foreground")}>
          {budget.text}
        </p>
      )}
    </>
  );
}

function Row({
  item,
  currency,
  today,
  onAdded,
}: {
  item: MonthItem<RecurringItem>;
  currency: string;
  today: string;
  onAdded: (result: Awaited<ReturnType<typeof addRecurring>>) => void;
}) {
  const [pending, startTransition] = useTransition();
  const title = item.note ?? item.categoryName;
  const amount = formatMoney(item.amountCents, currency);

  function add() {
    startTransition(async () => onAdded(await addRecurring({ id: item.id })));
  }

  return (
    <li aria-label={title} className="flex items-center gap-3 py-2.5">
      <CategoryIcon icon={item.categoryIcon} className="size-5 shrink-0 text-muted-foreground" />
      <div className={cn("min-w-0 flex-1", item.state === "upcoming" && "text-muted-foreground")}>
        <p className="truncate font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">
          {item.kind === "income" ? "Income" : "Expense"} ·{" "}
          {item.state === "upcoming" ? "Coming " : "Due "}
          {item.dueOn === today ? "today" : formatShortDate(item.dueOn)}
        </p>
      </div>
      <span className={cn("text-sm font-medium tabular-nums", item.kind === "income" && "text-success")}>
        {item.kind === "income" ? "+" : ""}
        {amount}
      </span>
      {item.state === "added" ? (
        <span className="flex w-24 items-center justify-end gap-1 text-sm text-success">
          <Check className="size-4" aria-hidden />
          Added
        </span>
      ) : (
        <Button
          size="sm"
          variant={item.state === "due" ? "default" : "outline"}
          className="w-24"
          disabled={pending}
          onClick={add}
          aria-label={`${item.state === "due" ? "Add" : "Add now"}: ${title}`}
        >
          {pending ? "Adding…" : item.state === "due" ? "Add" : "Add now"}
        </Button>
      )}
    </li>
  );
}
