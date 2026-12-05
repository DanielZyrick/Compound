import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { requireOnboardedUser } from "@/lib/auth/dal";
import { getCategories, getRecurring } from "@/lib/money/queries";
import { RecurringList } from "./recurring-list";

export const metadata: Metadata = { title: "Repeating" };

export default function RecurringPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-8 md:py-10">
      <Link href="/money" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Money
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Repeating</h1>
      <p className="mt-1 text-muted-foreground">
        Rent, bills, subscriptions and salary. Money lists them each month for you to add with one tap; nothing is added
        on its own.
      </p>
      <Suspense fallback={<div aria-hidden className="mt-8 h-64 animate-pulse rounded-2xl bg-muted" />}>
        <Recurring />
      </Suspense>
    </main>
  );
}

async function Recurring() {
  const user = await requireOnboardedUser();
  const [items, categories] = await Promise.all([getRecurring(user.id), getCategories(user.id)]);

  if (items.length === 0) {
    return (
      <div className="mt-8 rounded-2xl border border-dashed p-8 text-center">
        <p className="font-medium">Nothing repeating yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          When you add an expense or income on Money, tick &ldquo;Repeats every month&rdquo;.
        </p>
        <Link href="/money" className="mt-3 inline-block text-sm text-primary hover:underline">
          Go to Money
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-8 flex flex-col gap-8">
      {(["expense", "income"] as const).map((kind) => {
        const mine = items.filter((i) => i.kind === kind);
        if (mine.length === 0) return null;
        return (
          <section key={kind}>
            <h2 className="mb-3 text-lg font-semibold">{kind === "expense" ? "Expenses" : "Income"}</h2>
            <RecurringList items={mine} categories={categories.filter((c) => c.kind === kind)} currency={user.currency} />
          </section>
        );
      })}
    </div>
  );
}
