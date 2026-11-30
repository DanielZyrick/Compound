// Practice evals: sends fixed mistakes to the real "Practice this" prompt and
// scores the first answer of each with the checks in lib/mistakes/practice-evals.ts.
//
//   npm run eval:practice                      every case, once
//   npm run eval:practice -- --runs=3          more answers per case
//   npm run eval:practice -- sql-having        only the named cases
//   npm run eval:practice -- --no-run          skip running the JavaScript
//
// It uses MODEL_FAST, as the app does for practice. It spends API credits (a
// cent or two a run), so it only runs when asked: never in the tests and never
// on deploy. It doesn't touch the database. Answers are saved to
// evals/out/practice/ (gitignored) to read afterwards.
import { mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { generateJson, type MessagesClient } from "../lib/ai/generate";
import {
  casePrompt,
  checkPractice,
  PRACTICE_CASES,
  runnableCode,
  runsCheck,
  summarisePractice,
  type PracticeCase,
  type PracticeResult,
} from "../lib/mistakes/practice-evals";
import { PRACTICE_SYSTEM_PROMPT, practiceSchema } from "../lib/mistakes/practice";
import { runBlock } from "./run-code";

try {
  process.loadEnvFile(".env.local");
} catch {
  // The environment is provided directly.
}

const args = process.argv.slice(2);
const runs = Number(args.find((arg) => arg.startsWith("--runs="))?.slice("--runs=".length) ?? 1);
const runCode = !args.includes("--no-run");
const wanted = args.filter((arg) => !arg.startsWith("--"));
if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error("--runs must be a whole number from 1 to 10.");

const model = process.env.MODEL_FAST;
if (!process.env.ANTHROPIC_API_KEY || !model) throw new Error("Set ANTHROPIC_API_KEY and MODEL_FAST in .env.local to run the evals.");

const unknown = wanted.filter((id) => !PRACTICE_CASES.some((c) => c.id === id));
if (unknown.length > 0) {
  throw new Error(`Unknown case: ${unknown.join(", ")}. Cases: ${PRACTICE_CASES.map((c) => c.id).join(", ")}`);
}
const cases = wanted.length > 0 ? PRACTICE_CASES.filter((c) => wanted.includes(c.id)) : PRACTICE_CASES;

const OUT = "evals/out/practice";
const CONCURRENCY = 4;
const client = new Anthropic();

type Answer = { checks: PracticeResult[] | null; delivered: boolean; exercise: unknown; error?: string };

/** One answer. The app's own code makes the request; the wrapper keeps the raw replies. */
async function ask(testCase: PracticeCase): Promise<Answer> {
  const replies: string[] = [];
  const messages = {
    create: async (...params: Parameters<Anthropic["beta"]["messages"]["create"]>) => {
      const response = (await client.beta.messages.create(...params)) as Anthropic.Beta.BetaMessage;
      replies.push(response.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join(""));
      return response;
    },
  } as unknown as MessagesClient;

  let delivered = false;
  let error: string | undefined;
  try {
    // The same request "Practice this" sends: schema, system prompt and model tier.
    await generateJson(messages, {
      schema: practiceSchema(testCase.original),
      model: model!,
      system: PRACTICE_SYSTEM_PROMPT,
      prompt: casePrompt(testCase),
    });
    delivered = true;
  } catch (cause) {
    error = cause instanceof Error ? cause.message.slice(0, 200) : String(cause);
  }
  if (replies.length === 0) return { checks: null, delivered, exercise: null, error };

  // The first reply is scored: a retry hides a mistake from the learner, but
  // it's still a mistake, and it costs a second call.
  let first: unknown = null;
  try {
    first = JSON.parse(replies[0]);
  } catch {
    // Not JSON at all: every check fails on null.
  }
  const checks = checkPractice(first, testCase);
  if (runCode) checks.push(runsCheck(runnableCode(first).map(runBlock)));
  return { checks, delivered, exercise: first ?? replies[0], error };
}

mkdirSync(OUT, { recursive: true });
console.log(`Practice evals: ${cases.length} mistakes × ${runs} on ${model}\n`);

const all: PracticeResult[][] = [];
let undelivered = 0;
const queue = [...cases];
await Promise.all(
  Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const answers = await Promise.all(Array.from({ length: runs }, () => ask(next)));
      writeFileSync(`${OUT}/${next.id}.json`, JSON.stringify({ model, original: next.original, wrongAnswer: next.wrongAnswer, answers }, null, 2));
      for (const answer of answers) {
        if (answer.checks) all.push(answer.checks);
        if (!answer.delivered) undelivered += 1;
      }
      const failed = answers.flatMap((a) => a.checks?.filter((r) => r.passed === false) ?? []);
      const status = answers.some((a) => !a.checks) ? "ERROR" : failed.length === 0 ? "ok" : `${failed.length} failed`;
      console.log(`  ${next.id.padEnd(26)} ${next.original.type.padEnd(16)} ${status}`);
      for (const error of new Set(answers.flatMap((a) => (a.error ? [a.error] : [])))) console.log(`      error: ${error}`);
      // Notes on failed checks, and on code that couldn't be run; each once.
      const notes = answers.flatMap((a) => a.checks?.filter((r) => r.passed !== true && r.notes.length > 0) ?? []);
      for (const note of new Set(notes.flatMap((r) => r.notes.map((n) => `${r.check}: ${n}`)))) console.log(`      ${note}`);
    }
  }),
);

const rows = summarisePractice(all);
const width = Math.max(...rows.map((r) => r.label.length));
console.log(`\n${"Check".padEnd(width)}  Passed`);
for (const r of rows) console.log(`${r.label.padEnd(width)}  ${r.total === 0 ? "n/a" : `${r.passed} / ${r.total}`}`);
console.log(`\nAfter the app's one retry, ${all.length - undelivered} of ${all.length} learners got an exercise. Saved to ${OUT}/.`);

if (undelivered > 0) process.exitCode = 1;
