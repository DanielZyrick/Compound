import Link from "next/link";
import { TryDemoButton } from "@/components/try-demo-button";
import { buttonVariants } from "@/components/ui/button";
import { GrowthChart } from "./growth-chart";

export function Hero() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <div className="grid items-center gap-12 pt-8 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div>
          <p className="font-hand text-2xl text-primary">a notebook for getting 1% better</p>
          <h1 className="mt-3 text-5xl leading-[1.05] font-semibold tracking-tight text-balance md:text-7xl">
            Small daily steps, <em className="font-heading-italic font-medium text-primary">compounding</em> growth.
          </h1>
          <p className="mt-6 max-w-lg text-lg text-muted-foreground">
            Build habits, learn something every day, and finish the goals you start, one small step at a
            time.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/today" className={buttonVariants({ className: "h-11 px-5 text-base" })}>
              Get started, it&apos;s free
            </Link>
            <TryDemoButton className="h-11 px-5 text-base" />
          </div>
          <p className="mt-4 text-sm text-muted-foreground">Sign in with Google or GitHub, or look around a demo first. No credit card.</p>
        </div>

        <GrowthChart />
      </div>
    </section>
  );
}
