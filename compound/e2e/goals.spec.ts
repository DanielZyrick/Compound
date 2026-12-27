import { expect, test } from "@playwright/test";
import { addDays } from "../lib/dates/calendar";
import { db, open, seedGoal, signInFreshUser } from "./support";

// Goals in AI demo mode (forced by playwright.config.ts).

test("create a goal, then tick, add, rename and delete steps", async ({ page, context }) => {
  await signInFreshUser(context);
  await open(page, "/goals/new");

  await page.getByLabel("Your goal").fill("Launch my portfolio website");
  await page.getByLabel("Why it matters to you").fill("So I can apply for developer jobs with real projects.");
  await page.getByLabel("Anything specific?").fill("Three case studies and my own domain.");
  const deadline = addDays(new Date().toISOString().slice(0, 10), 30);
  await page.getByLabel("Deadline").fill(deadline);
  await expect(page.getByText(/Plan to finish by/)).toBeVisible();
  await page.getByRole("button", { name: "Create goal" }).click();

  // The goal page: plan, status and the example guide. Creating saves the plan
  // and opens the new goal, so allow more than the default 5 seconds.
  await expect(page).toHaveURL(/\/goals\/[0-9a-f-]{36}$/, { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Launch my portfolio website");
  // The whole line: Next.js keeps the form just left in the page, hidden (React Activity), and its box holds the same text.
  await expect(page.getByText(/^Details: Three case studies and my own domain\.$/)).toBeVisible();
  await expect(page.getByText("On track", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Execution guide" })).toBeVisible();

  // Tick the first step; it's saved, and progress moves above 0%.
  const plan = page.getByRole("main").getByRole("listitem");
  const firstStep = plan.first().getByRole("checkbox").first();
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/goals/"));
  await firstStep.click();
  await expect(firstStep).toHaveAttribute("aria-checked", "true");
  await saved;
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(plan.first().getByRole("checkbox").first()).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("progressbar", { name: "Goal progress" })).not.toHaveAttribute("aria-valuenow", "0");

  // Add a step to the first milestone, rename it, then delete it.
  await plan.first().getByRole("button", { name: "Add a step" }).click();
  await page.getByLabel("Step").fill("Ask a friend to review the plan");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Ask a friend to review the plan")).toBeVisible();

  await page.getByRole("button", { name: "Rename Ask a friend to review the plan" }).click();
  await page.getByLabel("Step").fill("Ask a mentor to review the plan");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Ask a mentor to review the plan")).toBeVisible();

  await page.getByRole("button", { name: "Delete Ask a mentor to review the plan" }).click();
  await expect(page.getByText("Ask a mentor to review the plan")).toBeHidden();

  // Today offers the goal's next step; ticking it moves on to the one after.
  await open(page, "/today");
  const card = page.getByRole("region", { name: "Goals" });
  const next = card.getByRole("checkbox");
  const before = await next.getAttribute("aria-label");
  await next.click();
  // The tick shows at once; the following step arrives when Today reloads.
  await expect(card.getByRole("checkbox")).not.toHaveAttribute("aria-label", before!, { timeout: 15_000 });
});

test("an at-risk goal shows a nav dot, and extending the deadline fixes it", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Started 20 days ago, due in 3 days, nothing done: it can't finish in time.
  const { id, today } = await seedGoal(user.id, {
    title: "Write my thesis draft",
    startOffset: -20,
    deadlineOffset: 3,
    bufferDays: 2,
    milestones: [
      { title: "Research", steps: ["Read five papers", "Write notes"] },
      { title: "Draft", steps: ["Write chapter one", "Write chapter two"] },
    ],
  });

  await open(page, "/goals");
  await expect(page.getByRole("main").getByText("At risk")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).first()).toContainText("(needs attention)");

  await open(page, `/goals/${id}`);
  await expect(page.getByRole("status")).toContainText("after the deadline");
  await page.getByLabel("New deadline").fill(addDays(today, 60));
  await page.getByRole("button", { name: "Extend deadline" }).click();
  await expect(page.getByText("On track", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("you'll finish by");
  // The first deadline is kept and shown next to the new one.
  await expect(page.getByRole("main").getByText(/· extended from/)).toBeVisible();

  // Archive it: it leaves the list.
  await page.getByRole("button", { name: "Archive goal" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page).toHaveURL(/\/goals$/);
  // Next.js keeps the previous page in the DOM (hidden) for instant back
  // navigation, so check what's visible rather than what exists.
  await expect(page.getByText("No goals yet.")).toBeVisible();
  await expect(page.getByText("Write my thesis draft")).toBeHidden();
});

test("ticking the last step shows the goal's recap", async ({ page, context }) => {
  const user = await signInFreshUser(context);
  // Started 9 days ago, due in 4 days with 2 buffer days; every step but the last is done.
  const { id, today } = await seedGoal(user.id, {
    title: "Run a 5K",
    startOffset: -9,
    deadlineOffset: 4,
    bufferDays: 2,
    milestones: [
      { title: "Build up", steps: ["Run 2K three times"] },
      { title: "Race week", steps: ["Run 4K", "Run the 5K"] },
    ],
  });
  await db
    .updateTable("goal_steps")
    .set({ done_on: today })
    .where("title", "in", ["Run 2K three times", "Run 4K"])
    .where("milestone_id", "in", db.selectFrom("goal_milestones").select("id").where("goal_id", "=", id))
    .execute();

  await open(page, `/goals/${id}`);
  await expect(page.getByRole("progressbar", { name: "Goal progress" })).toBeVisible();
  const last = page.getByRole("main").getByRole("checkbox", { checked: false });
  await expect(last).toHaveCount(1);
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/goals/"));
  await last.click();
  await saved;
  await page.reload();

  // The recap replaces the progress bar: finished today, 4 days early, no buffer used.
  const recap = page.getByRole("region", { name: "Recap" });
  await expect(recap).toContainText("4 days before the deadline");
  await expect(recap).toContainText("10 days");
  await expect(recap).toContainText("None");
  await expect(recap).toContainText("across 2 milestones");
  await expect(recap.getByRole("link", { name: "Set a new goal" })).toHaveAttribute("href", "/goals/new");
  await expect(page.getByRole("progressbar", { name: "Goal progress" })).toHaveCount(0);
});
