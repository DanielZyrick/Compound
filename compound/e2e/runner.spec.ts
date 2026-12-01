import { expect, test } from "@playwright/test";
import { sql } from "kysely";
import { db, open, signInFreshUser } from "./support";

// Running JavaScript in the browser: lesson examples and code-box answers,
// in a worker with its own security policy (no network) and a time limit.

test("JavaScript examples and answers run in the browser, safely", async ({ page, context }) => {
  test.setTimeout(60_000);
  const user = await signInFreshUser(context);

  // The worker is served with its own policy: eval allowed, network not.
  const worker = await page.request.get("/runner/javascript.js");
  const policy = worker.headers()["content-security-policy"];
  expect(policy).toContain("'unsafe-eval'");
  expect(policy).toContain("connect-src 'none'");

  await open(page, "/tracks/new");
  await page.getByText("Skill", { exact: true }).click();
  await page.getByLabel("What do you want to learn?").fill("JavaScript basics");
  await page.getByText("Beginner", { exact: true }).click();
  await page.getByText("7 days", { exact: true }).click();
  await page.getByRole("button", { name: "Create track" }).click();
  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  await page.getByRole("main").getByRole("listitem").first().getByRole("link").click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Start lesson" }).click();

  // The demo lesson's example prints what the lesson says.
  const example = page.getByRole("figure").filter({ hasText: "steps.js" });
  await example.getByRole("button", { name: "Run steps.js" }).click();
  const output = example.getByRole("status", { name: "Run output" });
  await expect(output).toContainText("READ > PRACTISE > REVIEW");
  await expect(output).toContainText("Matches the expected output");

  // Swap in a lesson with the hard cases: an endless loop, a network call,
  // a timer, a question's own code, and an answer typed in the code box.
  const fence = "```";
  const block = (filename: string, code: string, out: string) => ({ language: "javascript", filename, code, output: out, result: null });
  const lesson = {
    title: "Running code",
    minutes: 10,
    sections: [
      {
        heading: "Hard cases",
        paragraphs: ["Some code never stops, and some reaches for the network."],
        blocks: [
          block("loop.js", "while (true) {}", "never"),
          block("network.js", "await fetch('/api/account/export');\nconsole.log('fetched');", "fetched"),
          block("timer.js", "setTimeout(() => console.log('later'), 50);\nconsole.log('now');", "now\nlater"),
        ],
        figure: null,
      },
      { heading: "More", paragraphs: ["That's all."], blocks: [], figure: null },
    ],
    exercises: [
      {
        type: "multiple_choice",
        question: "What does this print?",
        code: { language: "javascript", filename: "guess.js", code: "console.log([1, 2].length);" },
        choices: ["`2`", "`1`", "Nothing"],
        answerIndex: 0,
        explanation: "`length` counts the items.",
      },
      {
        type: "multiple_choice",
        question: "Which method doubles every number?",
        code: null,
        choices: ["`map`", "`filter`", "`find`"],
        answerIndex: 0,
        explanation: "`map` changes every item.",
      },
      {
        type: "open",
        question: "Log every number in `[1, 2]` doubled, as one array.",
        code: null,
        hint: null,
        sampleAnswer: `${fence}javascript\nconsole.log([1, 2].map((n) => n * 2));\n${fence}`,
      },
    ],
  };
  await sql`
    update lessons set content = ${JSON.stringify(lesson)}::jsonb
    where track_day_id in (
      select track_days.id from track_days join tracks on tracks.id = track_days.track_id where tracks.user_id = ${user.id}
    )
  `.execute(db);
  await page.reload();
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");

  // An endless loop is stopped, and the page stays usable.
  const loop = main.getByRole("figure").filter({ hasText: "loop.js" });
  await loop.getByRole("button", { name: "Run loop.js" }).click();
  await expect(loop.getByRole("status", { name: "Run output" })).toContainText("Stopped after 3 seconds", { timeout: 8_000 });

  // The code can't reach the network, even this site.
  const network = main.getByRole("figure").filter({ hasText: "network.js" });
  await network.getByRole("button", { name: "Run network.js" }).click();
  const blocked = network.getByRole("status", { name: "Run output" });
  await expect(blocked).toContainText("TypeError");
  await expect(blocked).not.toContainText("fetched");

  // Timers finish before the run ends, as in Node.
  const timer = main.getByRole("figure").filter({ hasText: "timer.js" });
  await timer.getByRole("button", { name: "Run timer.js" }).click();
  await expect(timer.getByRole("status", { name: "Run output" })).toContainText("Matches the expected output");

  // A question's own code has no Run button: it would give the answer away.
  const question = page.locator("section").filter({ hasText: "Exercise 1" });
  await expect(question.getByRole("figure")).toContainText("console.log([1, 2].length);");
  await expect(question.getByRole("button", { name: /^Run/ })).toHaveCount(0);

  // The code box: run your answer before asking for feedback.
  const written = page.locator("section").filter({ hasText: "Exercise 3" });
  await written.getByRole("textbox").fill("console.log([1, 2].map((n) => n * 2));");
  await written.getByRole("button", { name: "Run your code" }).click();
  await expect(written.getByRole("status", { name: "Run output" })).toContainText("[ 2, 4 ]");
  await written.getByRole("textbox").fill("console.log(doubled);");
  await written.getByRole("button", { name: "Run your code" }).click();
  await expect(written.getByRole("status", { name: "Run output" })).toContainText("ReferenceError: doubled is not defined");
});
