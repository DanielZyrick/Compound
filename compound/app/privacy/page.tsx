import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { inlineLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Privacy" };

const CONTACT = "daniel.gayao7@gmail.com";
const UPDATED = "December 22, 2026";

// Fully static, and public in proxy.ts: Google's sign-in setup links here.
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8 md:py-14">
      <Link href="/" aria-label="Compound home">
        <Logo />
      </Link>

      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Privacy</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated {UPDATED}</p>

      <div className="mt-8 flex flex-col gap-8 leading-relaxed [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
        <p>
          Compound is a personal portfolio project by Daniel Zyrick Gayao. This page explains, in plain language, what
          it stores about you and why.
        </p>

        <section>
          <h2>What we store</h2>
          <ul>
            <li>
              <strong>Your account:</strong> your name, email address and profile picture, from Google or GitHub when you
              sign in. We never see your password.
            </li>
            <li>
              <strong>What you enter:</strong> your focus areas, your &quot;About you&quot; answers, habits and check-ins,
              learning tracks, answers and reflections, goals and their steps, notes, the expenses and income you
              record, and contacts you add (other people&apos;s names and details, which only you can see and which
              are never sent to the AI).
            </li>
            <li>
              <strong>Settings:</strong> your timezone and currency, and your reminder time if you turn reminders on.
            </li>
            <li>
              <strong>AI usage:</strong> a log of AI requests (when, which model, and how many tokens) to enforce a daily
              limit. The log doesn&apos;t contain your text.
            </li>
          </ul>
        </section>

        <section>
          <h2>How it&apos;s used</h2>
          <p>
            Only to run the app for you: to show your days, progress, goals and spending, and to create lessons, plans
            and feedback. There are no ads, no tracking scripts, and your data is never sold or shared for marketing.
          </p>
        </section>

        <section>
          <h2>Share pictures</h2>
          <p>
            Week, Month and Year in review can turn a review into a picture (Share your week, Share your month, Share
            your year). It&apos;s drawn when you press the button and isn&apos;t saved. It holds only counts and dates,
            such as the days you showed up and how many lessons you did: never amounts of money, and never the names of
            your habits, goals, tracks or the people you keep in touch with. Compound doesn&apos;t post it anywhere: it
            comes to you through your device&apos;s share sheet or as a download, and where it goes from there is up to
            you.
          </p>
        </section>

        <section>
          <h2>Services that handle your data</h2>
          <ul>
            <li>
              <strong>Vercel</strong> hosts the app.
            </li>
            <li>
              <strong>Neon</strong> stores the database (PostgreSQL).
            </li>
            <li>
              <strong>Anthropic</strong> (the Claude API) receives the text needed for AI features, such as a goal or
              topic you describe, your focus areas and &quot;About you&quot; answers (to fit the content to you), and the
              answers you ask feedback on. If you choose to fill in About you from a resume, the PDF is sent to
              Anthropic once to draft your answers; Compound doesn&apos;t store the file. Under Anthropic&apos;s commercial terms, API data isn&apos;t used to train
              their models.
            </li>
            <li>
              <strong>Google</strong> or <strong>GitHub</strong> handle sign-in.
            </li>
            <li>
              <strong>Your browser&apos;s push service</strong> (Google, Mozilla, Apple or Microsoft, depending on the
              browser) delivers reminders if you turn them on. Each message is encrypted for your device, so the push
              service can&apos;t read it.
            </li>
            <li>
              <strong>Sentry</strong> receives error reports when something breaks: the error, the page it happened on
              (without anything after a &quot;?&quot; in the address) and your account&apos;s internal ID. Never your
              email, name, IP address, cookies or anything you&apos;ve written.
            </li>
          </ul>
        </section>

        <section>
          <h2>Reminders</h2>
          <p>
            Reminders are optional and off until you turn them on in Settings. Turning them on stores your
            device&apos;s notification address, which comes from your browser&apos;s push service, and the keys used to
            encrypt messages for that device, along with the time you chose, the date of your last reminder, and, if
            you pause them, the day they start again.
          </p>
          <p className="mt-2">
            A reminder names what&apos;s left for the day: your habits, to-dos that are due, and the people you planned
            to follow up with. On Sundays, the 1st of the month and January 1 it carries your review&apos;s sentence
            instead, plus what&apos;s left. Each message is encrypted for your device before it leaves Compound, so the
            push service delivers it without being able to read it, and drops it if your device doesn&apos;t pick it up
            within 4 hours.
          </p>
          <p className="mt-2">
            Turning notifications off on a device deletes its address. A device that no longer accepts them is
            forgotten the next time a reminder is sent, and deleting your account deletes them all.
          </p>
        </section>

        <section>
          <h2>Google Calendar</h2>
          <p>
            Connecting Google Calendar is optional. If you connect it, Compound asks Google for read-only access and
            stores only an encrypted connection key, so it can show your upcoming events to you. Events are fetched
            from Google when you view them and aren&apos;t stored. They&apos;re never shared, never sent to the AI, and
            never used for anything except showing them to you. You can disconnect in Settings at any time, which
            removes Compound&apos;s access and deletes the key.
          </p>
          <p>
            Compound&apos;s use of information received from Google APIs adheres to the{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              className={inlineLink}
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
        </section>

        <section>
          <h2>Cookies and your device</h2>
          <p>
            One essential cookie keeps you signed in. It&apos;s encrypted and contains only your account ID, name and
            email.
          </p>
          <p className="mt-2">
            So you can still see it without a connection, your browser keeps a copy of the last Today page you opened,
            on your device only. It&apos;s deleted when you sign out.
          </p>
        </section>

        <section>
          <h2>Your choices</h2>
          <p>
            You can change your name, timezone and currency in Settings, and edit or delete your habits, goals, steps and
            transactions at any time. Under Settings → Your data you can download a copy of everything as a JSON file,
            and delete your account, which removes it and everything in it straight away and disconnects Google
            Calendar. For anything else, email{" "}
            <a href={`mailto:${CONTACT}`} className={inlineLink}>
              {CONTACT}
            </a>
            . Requests are handled within 30 days.
          </p>
        </section>

        <section>
          <h2>Changes</h2>
          <p>If this policy changes, the date at the top will change too.</p>
        </section>
      </div>

      <Link
        href="/"
        className="mt-12 flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to home
      </Link>
    </main>
  );
}
