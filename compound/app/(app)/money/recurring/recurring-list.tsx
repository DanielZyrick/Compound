"use client";

import { useState, useTransition } from "react";
import { CategoryIcon } from "@/components/money/category-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { centsToInput, formatMoney } from "@/lib/money/amount";
import type { MoneyCategory, RecurringItem } from "@/lib/money/queries";
import { describeSchedule } from "@/lib/money/recurring";
import { stopRecurring, updateRecurring } from "./actions";

type Props = { items: RecurringItem[]; categories: MoneyCategory[]; currency: string };

export function RecurringList({ items, categories, currency }: Props) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <RecurringRow key={item.id} item={item} categories={categories} currency={currency} />
      ))}
    </ul>
  );
}

function RecurringRow({ item, categories, currency }: { item: RecurringItem; categories: MoneyCategory[]; currency: string }) {
  const [mode, setMode] = useState<"view" | "edit" | "stop">("view");
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const title = item.note ?? item.categoryName;

  function stop() {
    startTransition(async () => {
      const result = await stopRecurring({ id: item.id });
      setErrors(result.errors);
    });
  }

  return (
    <li className="rounded-xl border p-3" aria-label={title}>
      {mode === "edit" ? (
        <EditRecurring item={item} categories={categories} onDone={() => setMode("view")} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <CategoryIcon icon={item.categoryIcon} className="size-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{title}</p>
            <p className="text-sm text-muted-foreground">
              <span className="tabular-nums">{formatMoney(item.amountCents, currency)}</span>
              {item.note && <> · {item.categoryName}</>} · {describeSchedule(item.dayOfMonth)}
            </p>
          </div>
          {mode === "stop" ? (
            <div className="flex items-center gap-2">
              <span className="text-sm">Stop repeating? What it added stays.</span>
              <Button variant="ghost" size="sm" onClick={() => setMode("view")} disabled={pending}>
                Cancel
              </Button>
              <Button variant="destructive" size="sm" onClick={stop} disabled={pending}>
                {pending ? "Stopping…" : "Stop"}
              </Button>
            </div>
          ) : (
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => setMode("edit")}>
                Edit
              </Button>
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setMode("stop")}>
                Stop
              </Button>
            </div>
          )}
        </div>
      )}
      {errors.length > 0 && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {errors.join(" ")}
        </p>
      )}
    </li>
  );
}

function EditRecurring({
  item,
  categories,
  onDone,
}: {
  item: RecurringItem;
  categories: MoneyCategory[];
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(centsToInput(item.amountCents));
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const [note, setNote] = useState(item.note ?? "");
  const [day, setDay] = useState(String(item.dayOfMonth));
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const id = `recurring-${item.id}`;
  // An archived category stays selectable on the item that already has it.
  const options = categories.some((c) => c.id === item.categoryId)
    ? categories
    : [...categories, { id: item.categoryId, name: item.categoryName }];

  function save(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateRecurring({ id: item.id, amount, categoryId, note, dayOfMonth: day });
      if (result.errors.length > 0) setErrors(result.errors);
      else onDone();
    });
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-amount`}>Amount</Label>
          <Input id={`${id}-amount`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-day`}>Day of the month</Label>
          <select
            id={`${id}-day`}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-category`}>Category</Label>
          <select
            id={`${id}-category`}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-note`}>Note (optional)</Label>
          <Input id={`${id}-note`} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {/^\d+$/.test(day) ? describeSchedule(Number(day)) : ""}. Changes apply from now on; what it already added stays.
      </p>
      {errors.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {errors.join(" ")}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
