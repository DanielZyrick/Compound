import { addDays, weekdayOf } from "@/lib/dates/calendar";
import type { CalendarDate, DailyMinutes, MoneyKind, Weekday } from "@/lib/db/types";
import type { GoalPlan } from "@/lib/goals/plan";
import { EVERY_DAY } from "@/lib/habits/weekly";
import { bufferDaysFor, DEFAULT_BUFFER_PERCENT, plannedDueDates, workEndFor } from "@/lib/goals/schedule";
import { demoLesson } from "@/lib/lessons/demo";
import type { LessonContent } from "@/lib/lessons/schema";
import { demoPractice } from "@/lib/mistakes/practice";
import { dueDateIn } from "@/lib/money/recurring";
import { monthOf, shiftMonth } from "@/lib/money/summary";
import type { NoteColor } from "@/lib/notes/colors";
import { findReadingPlan } from "@/lib/reading/plans";
import { demoPlan } from "@/lib/tracks/plan";

// The sample account behind "Try the demo": about twelve weeks of realistic
// activity (enough for Your patterns, a last month to compare with and a few
// months on Year in review), every date relative to the visitor's today. Pure
// (no database), so it can be tested; lib/demo/create.ts saves it.

/** How long a demo account lasts before it's deleted. */
export const DEMO_LIFETIME_HOURS = 24;
/** At most this many new demo accounts per hour, across everyone. */
export const DEMO_HOURLY_CAP = 50;
/** How far back the demo's history goes: 12 weeks, the window Your patterns looks at. */
export const DEMO_HISTORY_DAYS = 84;

const peso = (amount: number) => Math.round(amount * 100); // amounts are stored in cents

export type DemoHabit = {
  name: string;
  schedule: Weekday[];
  /** "N times a week, any days"; null: set days. */
  weeklyTarget: number | null;
  checkins: CalendarDate[];
  /** Rest days (lib/habits/rest.ts); only on a set-days habit. */
  rests: CalendarDate[];
  /** Notes on check-ins ("ran 5 km"); each on one of its check-in dates. */
  notes: { date: CalendarDate; text: string }[];
  /** The track whose lessons tick it: the Python one going now, or the one finished earlier. */
  track: "skill" | "finished" | null;
  /** How many days ago it was made: the start of its history. */
  startedDaysAgo: number;
  /** How many days ago it was archived; null while active. */
  retiredDaysAgo: number | null;
};

type Miss = { exercise: number; choice: number };
/** A practice exercise for a mistake (day, exercise), written and answered right on those days. */
type PracticeSpec = { day: number; exercise: number; writtenOn: CalendarDate; answeredOn: CalendarDate };

export type DemoData = ReturnType<typeof demoData>;

export function demoData(today: CalendarDate) {
  const ago = (days: number) => addDays(today, -days);

  // Learning: a 14-day Python track, days 1 to 4 done (one a day), day 5 open today.
  const trackDaysAgo = 4;
  const skillTrack = lessonTrack({
    topic: "Python for automating everyday tasks",
    type: "skill",
    details: "I want to rename files and clean up spreadsheets at work. I know what variables are already.",
    totalDays: 14,
    startDate: ago(trackDaysAgo),
    daysDone: 4,
    // Two wrong multiple-choice picks (exercise index, choice index). Day 2's
    // was fixed in practice yesterday (its check-back comes in a week); day 4's
    // is still to review.
    misses: { 2: { exercise: 1, choice: 1 }, 4: { exercise: 0, choice: 3 } },
    practice: [{ day: 2, exercise: 1, writtenOn: ago(1), answeredOn: ago(1) }],
  });
  const lessonDates = skillTrack.days.flatMap((d) => (d.completedOn ? [d.completedOn] : []));

  // An earlier thinking track, finished one day a day (40 to 34 days ago), so
  // Learn's Completed list and a track recap have something to show. Its habit
  // was retired the day it finished, as finishing a real track does.
  const finishedDaysAgo = 40;
  const finishedTrack = lessonTrack({
    topic: "Problem solving for developers",
    type: "thinking",
    details: null,
    totalDays: 7,
    startDate: ago(finishedDaysAgo),
    daysDone: 7,
    // One mistake through the whole loop: wrong on day 3, fixed in practice the
    // next day, then right on its check-back a week after that: learned.
    misses: { 3: { exercise: 0, choice: 2 } },
    practice: [
      { day: 3, exercise: 0, writtenOn: ago(37), answeredOn: ago(37) },
      { day: 3, exercise: 0, writtenOn: ago(30), answeredOn: ago(30) },
    ],
  });

  // Reading: John, day 1 read yesterday with a reflection, day 2 open today.
  const john = findReadingPlan("john-21")!;
  const readingTrack = {
    planId: john.id,
    title: john.title,
    startDate: ago(1),
    days: john.days.map((d) => ({
      day: d.day,
      title: d.passage,
      summary: `Read ${d.passage}, then write a short reflection.`,
      completedOn: d.day === 1 ? ago(1) : null,
    })),
    reflection: {
      day: 1,
      text: "\"In the beginning was the Word.\" I want my days to start with what matters most, not with my phone.",
    },
  };

  // The history before the last three weeks (84 to 22 days ago), where the
  // older habits' earlier weeks come from.
  const earlier = datesBack(today, DEMO_HISTORY_DAYS).slice(0, DEMO_HISTORY_DAYS - 21);
  const onGymDays = (dates: CalendarDate[]) => dates.filter((d) => [1, 3, 5].includes(weekdayOf(d)));
  // Read: Saturdays mostly skipped (two kept) and three weekday misses, so Your
  // patterns has a best and a worst weekday and some comebacks to point out.
  const earlierSaturdays = earlier.filter((d) => weekdayOf(d) === 6);
  const keptSaturdays = [earlierSaturdays[1], earlierSaturdays[5]];
  const earlierRead = earlier.filter((d) =>
    weekdayOf(d) === 6 ? keptSaturdays.includes(d) : ![ago(30), ago(45), ago(61)].includes(d),
  );

  const habits: DemoHabit[] = [
    {
      // 3 times a week, any days: done Mon, Wed and Fri. In the last three weeks
      // the third gym day was skipped, so one week fell short; two earlier weeks
      // fell short too.
      name: "Go to the gym",
      schedule: EVERY_DAY,
      weeklyTarget: 3,
      checkins: [
        ...onGymDays(earlier).filter((_, i) => i !== 4 && i !== 14),
        ...onGymDays(datesBack(today, 21)).filter((_, i) => i !== 2),
      ],
      rests: [],
      notes: [],
      track: null,
      startedDaysAgo: DEMO_HISTORY_DAYS,
      retiredDaysAgo: null,
    },
    {
      // Every day: a current streak of 8, a miss before it, a rest day and a
      // patchy start to the last three weeks; before that, most days but Saturdays.
      name: "Read 10 pages",
      schedule: EVERY_DAY,
      weeklyTarget: null,
      checkins: [...earlierRead, ...datesBack(today, 20).filter((d) => ![ago(9), ago(13), ago(17)].includes(d))],
      rests: [ago(13)],
      notes: [
        { date: ago(1), text: "Finished the chapter on feedback loops" },
        { date: ago(3), text: "Read on the bus, 15 pages" },
        { date: ago(6), text: "Only 5 pages, but kept the streak" },
      ],
      track: null,
      startedDaysAgo: DEMO_HISTORY_DAYS,
      retiredDaysAgo: null,
    },
    {
      // Made with the track, so its history starts there.
      name: `Learn: ${skillTrack.title}`.slice(0, 60),
      schedule: EVERY_DAY,
      weeklyTarget: null,
      checkins: lessonDates,
      rests: [],
      notes: [],
      track: "skill",
      startedDaysAgo: trackDaysAgo,
      retiredDaysAgo: null,
    },
    {
      // The finished track's: ticked by its seven lessons, retired on the last one's day.
      name: `Learn: ${finishedTrack.title}`.slice(0, 60),
      schedule: EVERY_DAY,
      weeklyTarget: null,
      checkins: finishedTrack.days.map((d) => d.completedOn!),
      rests: [],
      notes: [],
      track: "finished",
      startedDaysAgo: finishedDaysAgo,
      retiredDaysAgo: finishedDaysAgo - (finishedTrack.days.length - 1),
    },
  ];

  // Goal: started two weeks ago, 60 days long, first milestone done, second under way.
  const goalStart = ago(14);
  const deadline = addDays(goalStart, 59);
  const bufferDays = bufferDaysFor(goalStart, deadline, DEFAULT_BUFFER_PERCENT);
  const goalPlan = portfolioPlan();
  const dues = plannedDueDates(goalStart, workEndFor(deadline, bufferDays), goalPlan.milestones.map((m) => m.weight));
  const doneOn: (CalendarDate | null)[][] = [
    [ago(13), ago(10), ago(7)],
    [ago(4), ago(1), null, null],
    [null, null, null],
  ];
  const goal = {
    title: "Launch my portfolio website",
    why: "So I can apply for developer jobs with real projects to show.",
    details: "Built with Next.js: three case studies, a contact form and my own domain.",
    startDate: goalStart,
    deadline,
    bufferDays,
    targetCents: peso(30_000),
    guide: goalPlan.guide,
    milestones: goalPlan.milestones.map((m, i) => ({
      position: i + 1,
      title: m.title,
      description: m.description,
      weight: m.weight,
      plannedDue: dues[i],
      steps: m.steps.map((title, j) => ({ position: j + 1, title, doneOn: doneOn[i]?.[j] ?? null })),
    })),
  };

  // An earlier goal, finished four weeks ago: from no running at all to a 5K.
  const fiveKStart = ago(78);
  const fiveKDeadline = addDays(fiveKStart, 55);
  const fiveKBuffer = bufferDaysFor(fiveKStart, fiveKDeadline, DEFAULT_BUFFER_PERCENT);
  const fiveKPlan: { title: string; description: string; weight: number; steps: [string, number][] }[] = [
    {
      title: "Build the habit",
      description: "Running is part of the week, not a special event.",
      weight: 1,
      steps: [
        ["Run 2 km three times in one week", 76],
        ["Find a safe route near home", 72],
        ["Run before work for two weeks", 66],
      ],
    },
    {
      title: "Build up the distance",
      description: "You can run 5 km in training without stopping.",
      weight: 2,
      steps: [
        ["Run 3 km without stopping", 58],
        ["Run 4 km", 47],
        ["Run 5 km in training", 38],
      ],
    },
    {
      title: "Race day",
      description: "You've run a real 5K, start to finish.",
      weight: 1,
      steps: [
        ["Sign up for a fun run", 35],
        ["Run the 5K", 27],
      ],
    },
  ];
  const fiveKDues = plannedDueDates(fiveKStart, workEndFor(fiveKDeadline, fiveKBuffer), fiveKPlan.map((m) => m.weight));
  const finishedGoal = {
    title: "Run my first 5K",
    why: "To have more energy for work, and to prove I can finish something hard.",
    details: "From no running at all to a 5K fun run, without getting injured.",
    startDate: fiveKStart,
    deadline: fiveKDeadline,
    bufferDays: fiveKBuffer,
    finishedOn: ago(27),
    milestones: fiveKPlan.map((m, i) => ({
      position: i + 1,
      title: m.title,
      description: m.description,
      weight: m.weight,
      plannedDue: fiveKDues[i],
      steps: m.steps.map(([title, daysAgo], j) => ({ position: j + 1, title, doneOn: ago(daysAgo) })),
    })),
  };

  // Money: budgets on three categories and about twelve weeks of entries.
  const budgets: Record<string, number> = { Food: peso(8_000), Transport: peso(2_500), Fun: peso(2_000) };
  const entry = (kind: MoneyKind, category: string, amount: number, note: string | null, daysAgo: number, toGoal = false) => ({
    kind,
    category,
    amountCents: peso(amount),
    note,
    occurredOn: ago(daysAgo),
    toGoal,
    recurring: null as string | null,
  });

  // Repeating items, each started two months ago on its day and added in each
  // month since. This month, pay and the internet bill are added once their day
  // has come; the music subscription is left, so Money shows one to add (or
  // coming up, early in the month).
  const thisMonth = monthOf(today);
  const lastMonth = shiftMonth(thisMonth, -1);
  const twoMonthsAgo = shiftMonth(thisMonth, -2);
  const repeating = (
    key: string,
    kind: MoneyKind,
    category: string,
    amount: number,
    note: string,
    daysAgo: number,
    addThisMonth: boolean,
  ) => {
    const dayOfMonth = Number(ago(daysAgo).slice(8));
    const startsOn = dueDateIn(dayOfMonth, twoMonthsAgo);
    const lastOne = dueDateIn(dayOfMonth, lastMonth);
    const thisOne = dueDateIn(dayOfMonth, thisMonth);
    return { key, kind, category, amountCents: peso(amount), note, dayOfMonth, startsOn, lastOne, thisOne, addThisMonth };
  };
  const recurring = [
    repeating("pay", "income", "Salary", 25_000, "Monthly pay", 3, true),
    repeating("internet", "expense", "Bills", 2_800, "Internet and phone", 5, true),
    repeating("music", "expense", "Fun", 279, "Music subscription", 1, false),
  ];
  const fromRepeating = recurring.flatMap((r) =>
    [r.startsOn, r.lastOne, ...(r.addThisMonth && r.thisOne <= today ? [r.thisOne] : [])].map((occurredOn) => ({
      kind: r.kind,
      category: r.category,
      amountCents: r.amountCents,
      note: r.note,
      occurredOn,
      toGoal: false,
      recurring: r.key,
    })),
  );

  const transactions = [
    ...fromRepeating,
    entry("income", "Side job", 4_500, "Landing page for a friend's bakery", 12, true),
    entry("income", "Side job", 3_500, "Fixed a WordPress site", 26, true),
    entry("expense", "Food", 180, "Coffee and pandesal", 0),
    entry("expense", "Food", 320, "Lunch with the team", 1),
    entry("expense", "Transport", 120, "Jeepney and MRT", 1),
    entry("expense", "Food", 1_450, "Groceries", 2),
    entry("expense", "Transport", 250, "Grab home", 4),
    entry("expense", "Fun", 650, "Movie night", 6),
    entry("expense", "Food", 260, "Dinner", 7),
    entry("expense", "Transport", 90, null, 8),
    entry("expense", "Education", 499, "Python course", 9),
    entry("expense", "Health", 1_500, "Gym membership", 10),
    entry("expense", "Food", 1_320, "Groceries", 11),
    entry("expense", "Shopping", 1_800, "Running shoes", 14),
    entry("expense", "Transport", 300, null, 15),
    entry("expense", "Food", 540, "Family lunch", 16),
    entry("expense", "Fun", 1_200, "Concert ticket", 20),
    entry("expense", "Giving", 500, "Church offering", 21),
    entry("expense", "Food", 1_280, "Groceries", 23),
    // The weeks before.
    entry("expense", "Transport", 110, null, 29),
    entry("expense", "Fun", 420, "Bowling with friends", 31),
    entry("expense", "Food", 1_350, "Groceries", 33),
    entry("expense", "Food", 380, "Merienda with the team", 36),
    entry("expense", "Transport", 280, "Grab in the rain", 39),
    entry("expense", "Health", 1_500, "Gym membership", 40),
    entry("expense", "Food", 1_400, "Groceries", 44),
    entry("income", "Side job", 3_000, "Logo for a cousin's shop", 48),
    entry("expense", "Giving", 500, "Church offering", 49),
    entry("expense", "Food", 1_250, "Groceries", 55),
    entry("expense", "Fun", 900, "Birthday dinner", 57),
    entry("expense", "Transport", 150, null, 60),
    entry("expense", "Shopping", 650, "Work shirt", 63),
    entry("expense", "Food", 1_380, "Groceries", 66),
    entry("expense", "Food", 300, "Lunch out", 69),
    entry("expense", "Health", 1_500, "Gym membership", 70),
    entry("expense", "Transport", 95, null, 73),
    entry("expense", "Food", 1_300, "Groceries", 77),
    entry("expense", "Giving", 500, "Church offering", 77),
    entry("expense", "Education", 350, "Second-hand book on JavaScript", 80),
  ];

  const notes: {
    title: string;
    body: string | null;
    pinned: boolean;
    color: NoteColor;
    dueOn: CalendarDate | null;
    doneOn: CalendarDate | null;
    /** A repeating to-do (weekly here, so no day of the month to keep). */
    repeat?: "weekly";
  }[] = [
    {
      title: "Portfolio ideas",
      body: "Write the Compound case study first. Add a short video of the app.",
      pinned: true,
      color: "yellow",
      dueOn: null,
      doneOn: null,
    },
    { title: "Renew gym membership", body: null, pinned: false, color: "orange", dueOn: today, doneOn: null },
    // The next Sunday after today (a week on Sundays), so its date always matches its name and it's never due yet.
    { title: "Call Mom on Sunday", body: null, pinned: false, color: "blue", dueOn: addDays(today, 7 - weekdayOf(today)), doneOn: null },
    { title: "Water the plants", body: null, pinned: false, color: "green", dueOn: addDays(today, 2), doneOn: null, repeat: "weekly" },
    { title: "Fix the contact form bug", body: "Emails weren't sending on mobile.", pinned: false, color: "green", dueOn: null, doneOn: ago(1) },
    { title: "Pay the electricity bill", body: null, pinned: false, color: "pink", dueOn: ago(34), doneOn: ago(33) },
    { title: "Book a dentist appointment", body: null, pinned: false, color: "blue", dueOn: null, doneOn: ago(46) },
    { title: "Return the library book", body: null, pinned: false, color: "yellow", dueOn: ago(60), doneOn: ago(61) },
  ];

  const contacts = [
    {
      name: "Ana Reyes",
      company: "Brightlane Studio",
      role: "Senior frontend developer",
      whereMet: "A web developers' meetup in Manila",
      email: "ana@example.com",
      notes: "Offered to review my portfolio once it's live.",
      followUpOn: ago(1), // due: shows on Today
      linkedToGoal: true,
      touchpoints: [
        { happenedOn: ago(52), note: "Met at the meetup; she builds design systems" },
        { happenedOn: ago(20), note: "Coffee chat about her team's work" },
      ],
    },
    {
      name: "Marco Santos",
      company: "Lumen Labs",
      role: "Engineering manager",
      whereMet: "LinkedIn",
      email: null,
      notes: "Hiring junior developers next quarter.",
      followUpOn: addDays(today, 10),
      linkedToGoal: false,
      touchpoints: [{ happenedOn: ago(6), note: "Sent my resume" }],
    },
  ];

  return {
    user: { name: "Alex" },
    focus: { goal: "career" as const, description: "Land my first full-time developer job this year." },
    profile: {
      role: "Junior web developer",
      improve: "Writing cleaner code and automating boring work",
      skills: "HTML, CSS, JavaScript, a little React",
      interests: "Productivity, design, basketball",
      dailyMinutes: 20 as DailyMinutes,
    },
    habits,
    skillTrack,
    finishedTrack,
    readingTrack,
    goal,
    finishedGoal,
    budgets,
    recurring,
    transactions,
    notes,
    contacts,
  };
}

/**
 * A demo skill or thinking track from the demo plan: the first `daysDone` days
 * done one a day from `startDate`, each with its demo lesson.
 */
function lessonTrack({
  topic,
  type,
  details,
  totalDays,
  startDate,
  daysDone,
  misses,
  practice,
}: {
  topic: string;
  type: "skill" | "thinking";
  details: string | null;
  totalDays: number;
  startDate: CalendarDate;
  daysDone: number;
  /** Wrong multiple-choice first picks, by day number. */
  misses: Record<number, Miss>;
  /** Practice for those mistakes (multiple choice, so graded even in demo mode), oldest first. */
  practice: PracticeSpec[];
}) {
  const plan = demoPlan({ topic, type, level: "beginner", totalDays });
  const days = plan.days.map((d) => {
    const done = d.day <= daysDone;
    return {
      ...d,
      completedOn: done ? addDays(startDate, d.day - 1) : null,
      missed: misses[d.day] ?? null,
      lesson: done ? (demoLesson({ type, topic, dayTitle: d.title, daySummary: d.summary }) satisfies LessonContent) : null,
    };
  });
  return {
    title: plan.title,
    topic,
    type,
    details,
    level: "beginner" as const,
    startDate,
    days,
    practice: practice.map((p, i) => {
      const original = days[p.day - 1].lesson!.exercises[p.exercise];
      // Numbered per mistake, as the app numbers them (the demo exercise moves its right answer each time).
      const number = practice.slice(0, i + 1).filter((q) => q.day === p.day && q.exercise === p.exercise).length;
      const { exercise } = demoPractice(original, number);
      if (exercise.type !== "multiple_choice") throw new Error("demo practice is multiple choice only");
      return { ...p, content: exercise, answer: String(exercise.answerIndex) };
    }),
  };
}

export type DemoLessonTrack = ReturnType<typeof lessonTrack>;

/** The last `count` days before today, oldest first. */
function datesBack(today: CalendarDate, count: number): CalendarDate[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i - count));
}

/** A goal plan written for the demo's portfolio goal (passes goalPlanSchema). */
function portfolioPlan(): GoalPlan {
  return {
    milestones: [
      {
        title: "Plan the site",
        description: "You know which projects to show, what each page says, and how it will look.",
        weight: 1,
        steps: ["Pick three projects for case studies", "Sketch the home and project pages", "Buy the domain"],
      },
      {
        title: "Build the first version",
        description: "Every page works with real content, even if it isn't polished yet.",
        weight: 3,
        steps: [
          "Set up Next.js and deploy an empty site",
          "Write the first case study",
          "Build the contact form",
          "Write the other two case studies",
        ],
      },
      {
        title: "Polish and launch",
        description: "The site is fast, checked on a phone, and shared with people who can help.",
        weight: 1,
        steps: ["Ask two developers for feedback", "Fix what they found", "Share it on LinkedIn"],
      },
    ],
    guide: {
      approach:
        "This is an example guide in a demo account. Ship a rough version early, then improve it with feedback, rather than polishing one page for weeks.",
      firstSteps: [
        "Write the first case study's outline in 20 minutes",
        "Deploy the empty site so every change goes live",
        "Message one developer friend to review it next week",
      ],
      pitfalls: [
        { pitfall: "Redesigning instead of finishing", avoid: "Freeze the design until all three case studies are written." },
        { pitfall: "Showing too many small projects", avoid: "Three strong case studies beat ten links." },
      ],
      stayOnTrack: "Tick off one step a day and check the goal's status every Sunday.",
    },
  };
}
