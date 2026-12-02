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
      {
        heading: "Waiting",
        paragraphs: ["Code can wait for a timer without the whole program waiting."],
        blocks: [
          block(
            "later.js",
            "const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));\nasync function main() {\n  await sleep(50);\n  console.log('done');\n}\nmain();",
            "done",
          ),
          block(
            "print.js",
            "class Person {\n  constructor(name) {\n    this.name = name;\n  }\n}\nconsole.log(new Person('Ana'));\nconsole.log([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);\nconsole.log(\"%s is %d\", 'Ana', 30);",
            // Exactly what Node prints for this code.
            "Person { name: 'Ana' }\n[\n  1, 2, 3, 4,  5,\n  6, 7, 8, 9, 10\n]\nAna is 30",
          ),
        ],
        figure: null,
      },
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

  // Code after an awaited timer still prints, even when nothing awaits main().
  const later = main.getByRole("figure").filter({ hasText: "later.js" });
  await later.getByRole("button", { name: "Run later.js" }).click();
  await expect(later.getByRole("status", { name: "Run output" })).toContainText("Matches the expected output");

  // Printed the way Node prints it: class names, long arrays in columns, %s and %d.
  const printed = main.getByRole("figure").filter({ hasText: "print.js" });
  await printed.getByRole("button", { name: "Run print.js" }).click();
  await expect(printed.getByRole("status", { name: "Run output" })).toContainText("Matches the expected output");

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

test("Python runs in the browser with Pyodide, without the network", async ({ page, context }) => {
  test.setTimeout(120_000); // the first run downloads Python (about 13 MB from the local server)
  const user = await signInFreshUser(context);

  // The Python runner's policy: WebAssembly, and fetches only from Pyodide's own folder.
  const entry = await page.request.get("/runner/python");
  const policy = entry.headers()["content-security-policy"];
  expect(policy).toContain("'wasm-unsafe-eval'");
  expect(policy).not.toContain("'unsafe-eval'");
  expect(policy).toMatch(/connect-src https?:\/\/[^ ;]+\/runner\/pyodide\/(;|$)/);
  expect(entry.headers()["content-type"]).toContain("javascript");

  await open(page, "/tracks/new");
  await page.getByText("Skill", { exact: true }).click();
  await page.getByLabel("What do you want to learn?").fill("Python basics");
  await page.getByText("Beginner", { exact: true }).click();
  await page.getByText("7 days", { exact: true }).click();
  await page.getByRole("button", { name: "Create track" }).click();
  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  await page.getByRole("main").getByRole("listitem").first().getByRole("link").click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Start lesson" }).click();

  // The demo lesson's Python example prints what the lesson says.
  const example = page.getByRole("figure").filter({ hasText: "steps.py" });
  await example.getByRole("button", { name: "Run steps.py" }).click();
  const output = example.getByRole("status", { name: "Run output" });
  await expect(output).toContainText("Matches the expected output", { timeout: 90_000 });
  await expect(output).toContainText("1 read");

  // The hard cases, and a Python code-box answer.
  const fence = "```";
  const block = (filename: string, code: string, out: string) => ({ language: "python", filename, code, output: out, result: null });
  const lesson = {
    title: "Running Python",
    minutes: 10,
    sections: [
      {
        heading: "Hard cases",
        paragraphs: ["Some code never stops, and some reaches for the network."],
        blocks: [
          block("loop.py", "while True:\n    pass", "never"),
          block("js_fetch.py", "from js import fetch\nawait fetch('/api/account/export')\nprint('fetched')", "fetched"),
          block("pyfetch.py", "from pyodide.http import pyfetch\nawait pyfetch('/api/account/export')\nprint('fetched')", "fetched"),
        ],
        figure: null,
      },
      {
        heading: "Errors",
        paragraphs: ["A mistake shows where it happened."],
        blocks: [
          block("error.py", "def total(items):\n    return sum(prices)\nprint(total([1]))", "1"),
          block("turtle_draw.py", "import turtle\nturtle.forward(100)", ""),
          block("numbers.py", "import numpy\nprint(numpy.zeros(2))", "[0. 0.]"),
        ],
        figure: null,
      },
      {
        heading: "Programs",
        paragraphs: ["A program can start with a main function, or leave a task running."],
        blocks: [
          block("main.py", "def main():\n    print('hi')\n\nif __name__ == '__main__':\n    main()", "hi"),
          block(
            "ticker.py",
            "import asyncio\n\nasync def tick():\n    while True:\n        print('tick')\n        await asyncio.sleep(0.2)\n\nasyncio.create_task(tick())\nprint('started')",
            "started",
          ),
          block("wait.py", "import asyncio\n\nawait asyncio.sleep(0.6)\nprint('waited')", "waited"),
        ],
        figure: null,
      },
    ],
    exercises: [
      {
        type: "multiple_choice",
        question: "What does this print?",
        code: { language: "python", filename: "guess.py", code: "print(len([1, 2]))" },
        choices: ["`2`", "`1`", "Nothing"],
        answerIndex: 0,
        explanation: "`len` counts the items.",
      },
      {
        type: "multiple_choice",
        question: "Which builds a new list?",
        code: null,
        choices: ["A list comprehension", "A comment", "A docstring"],
        answerIndex: 0,
        explanation: "A comprehension builds a list.",
      },
      {
        type: "open",
        question: "Print every number in `[1, 2]` doubled, as one list.",
        code: null,
        hint: null,
        sampleAnswer: `${fence}python\nprint([n * 2 for n in [1, 2]])\n${fence}`,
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
  const figure = (name: string) => main.getByRole("figure").filter({ hasText: name });
  const runAndRead = async (name: string) => {
    await figure(name).getByRole("button", { name: `Run ${name}` }).click();
    return figure(name).getByRole("status", { name: "Run output" });
  };

  // An error shows the learner's own line and the error, not Pyodide's internals.
  const error = await runAndRead("error.py");
  await expect(error).toContainText("NameError: name 'prices' is not defined", { timeout: 90_000 });
  await expect(error).toContainText("line 2, in total");
  await expect(error).not.toContainText("_pyodide");

  // No network: neither the js module nor Pyodide's own fetch can reach /api.
  for (const name of ["js_fetch.py", "pyfetch.py"]) {
    const blocked = await runAndRead(name);
    await expect(blocked).toContainText("Error", { timeout: 30_000 });
    await expect(blocked).not.toContainText("fetched");
  }

  // A standard module a browser can't run says so; an outside package says it isn't available.
  const turtle = await runAndRead("turtle_draw.py");
  await expect(turtle).toContainText("turtle is part of Python's standard library, but it can't run in a browser.", { timeout: 30_000 });
  await expect(turtle).not.toContainText("Only Python's standard library");
  const numbers = await runAndRead("numbers.py");
  await expect(numbers).toContainText("No module named 'numpy'", { timeout: 30_000 });
  await expect(numbers).toContainText("Only Python's standard library is available here");

  // `if __name__ == "__main__":` works, as when a file is run with python.
  await expect(await runAndRead("main.py")).toContainText("Matches the expected output", { timeout: 30_000 });

  // A background task is stopped when its run ends. If it weren't, it would
  // print "tick" into the next run that waits (every 0.2 s, for 0.6 s).
  await expect(await runAndRead("ticker.py")).toContainText("started", { timeout: 30_000 });
  const waited = await runAndRead("wait.py");
  await expect(waited).toContainText("Matches the expected output", { timeout: 30_000 });
  await expect(waited).not.toContainText("tick");

  // An endless loop is stopped; the next run loads Python again and works.
  const loop = await runAndRead("loop.py");
  await expect(loop).toContainText("Stopped after 3 seconds", { timeout: 15_000 });

  const written = page.locator("section").filter({ hasText: "Exercise 3" });
  await written.getByRole("textbox").fill("print([n * 2 for n in [1, 2]])");
  await written.getByRole("button", { name: "Run your code" }).click();
  await expect(written.getByRole("status", { name: "Run output" })).toContainText("[2, 4]", { timeout: 90_000 });

  // A question's own code has no Run button.
  const question = page.locator("section").filter({ hasText: "Exercise 1" });
  await expect(question.getByRole("button", { name: /^Run/ })).toHaveCount(0);
});

test("SQL runs in the browser against each example's sample tables", async ({ page, context }) => {
  test.setTimeout(90_000);
  const user = await signInFreshUser(context);

  // The SQL worker keeps the strict runner policy: no network at all (the page hands it SQLite).
  const worker = await page.request.get("/runner/sql.js");
  expect(worker.headers()["content-security-policy"]).toContain("connect-src 'none'");

  await open(page, "/tracks/new");
  await page.getByText("Skill", { exact: true }).click();
  await page.getByLabel("What do you want to learn?").fill("SQL for data analysis");
  await page.getByText("Beginner", { exact: true }).click();
  await page.getByText("7 days", { exact: true }).click();
  await page.getByRole("button", { name: "Create track" }).click();
  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  await page.getByRole("main").getByRole("listitem").first().getByRole("link").click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Start lesson" }).click();

  // The demo example shows its sample tables, and its result as a table.
  const example = page.getByRole("figure").filter({ hasText: "SELECT name, city" });
  await example.getByText("Sample tables").click();
  await expect(example).toContainText("CREATE TABLE customers");
  await example.getByRole("button", { name: "Run SQL" }).click();
  const result = example.getByRole("status", { name: "Run output" }).getByRole("table");
  await expect(result.getByRole("columnheader")).toHaveText(["name", "city"], { timeout: 30_000 });
  await expect(result.getByRole("row")).toHaveCount(3); // the header and the two customers in Manila
  await expect(result.getByRole("row").nth(1)).toContainText("Ana Reyes");

  // A broken query, SQL without sample tables, a question's own SQL, and a code-box answer.
  const fence = "```";
  const tables = "CREATE TABLE staff (name TEXT, team TEXT);\nINSERT INTO staff VALUES ('Ana', 'Sales'), ('Ben', 'Ops'), ('Cara', 'Sales');";
  const sqlBlock = (filename: string, code: string, setup: string | null) => ({
    language: "sql",
    filename,
    code,
    output: null,
    result: "Lists people.",
    setup,
  });
  const lesson = {
    title: "Running SQL",
    minutes: 10,
    sections: [
      {
        heading: "Queries",
        paragraphs: ["Some queries have mistakes."],
        blocks: [sqlBlock("broken.sql", "SELECT nme FROM staff;", tables), sqlBlock("plain.sql", "SELECT name FROM staff;", null)],
        figure: null,
      },
      {
        heading: "Expected rows",
        paragraphs: ["The lesson lists the rows, as SQLite's command line prints them."],
        blocks: [
          { ...sqlBlock("sales.sql", "SELECT name, team FROM staff WHERE team = 'Sales' ORDER BY name;", tables), output: "Ana|Sales\nCara|Sales", result: null },
          sqlBlock("empty.sql", "SELECT name FROM staff;\nSELECT name, team FROM staff WHERE team = 'HR';", tables),
          {
            ...sqlBlock("average.sql", "SELECT AVG(price) AS average FROM prices;", "CREATE TABLE prices (price REAL);\nINSERT INTO prices VALUES (10), (30);"),
            output: "20.0",
            result: null,
          },
        ],
        figure: null,
      },
    ],
    exercises: [
      {
        type: "multiple_choice",
        question: "How many rows does this return?",
        code: { language: "sql", filename: "guess.sql", code: "SELECT name FROM staff WHERE team = 'Sales';" },
        choices: ["`2`", "`1`", "`3`"],
        answerIndex: 0,
        explanation: "Two people are in Sales.",
      },
      {
        type: "multiple_choice",
        question: "Which clause filters rows?",
        code: null,
        choices: ["`WHERE`", "`ORDER BY`", "`SELECT`"],
        answerIndex: 0,
        explanation: "`WHERE` filters rows.",
      },
      {
        type: "open",
        question: "Using the staff table, list the names of everyone in Sales.",
        code: { language: "sql", filename: "tables.sql", code: tables },
        hint: null,
        sampleAnswer: `${fence}sql\nSELECT name FROM staff WHERE team = 'Sales';\n${fence}`,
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

  // SQLite's own error, for a misspelt column.
  const broken = main.getByRole("figure").filter({ hasText: "broken.sql" });
  await broken.getByRole("button", { name: "Run broken.sql" }).click();
  await expect(broken.getByRole("status", { name: "Run output" })).toContainText("no such column: nme", { timeout: 30_000 });

  // Rows the lesson lists are checked against what the query really returns.
  const sales = main.getByRole("figure").filter({ hasText: "sales.sql" });
  await sales.getByRole("button", { name: "Run sales.sql" }).click();
  await expect(sales.getByRole("status", { name: "Run output" })).toContainText("Matches the expected output");

  // The last SELECT found no rows: its own columns and "No rows.", not the first SELECT's table.
  const empty = main.getByRole("figure").filter({ hasText: "empty.sql" });
  await empty.getByRole("button", { name: "Run empty.sql" }).click();
  const emptyOutput = empty.getByRole("status", { name: "Run output" });
  await expect(emptyOutput.getByRole("columnheader")).toHaveText(["name", "team"]);
  await expect(emptyOutput).toContainText("No rows.");
  await expect(emptyOutput).not.toContainText("Ana");

  // A REAL that SQLite prints as 20.0 matches, though the browser shows 20.
  const average = main.getByRole("figure").filter({ hasText: "average.sql" });
  await average.getByRole("button", { name: "Run average.sql" }).click();
  await expect(average.getByRole("status", { name: "Run output" })).toContainText("Matches the expected output");

  // No sample tables, no Run: there'd be nothing to query.
  await expect(main.getByRole("figure").filter({ hasText: "plain.sql" }).getByRole("button", { name: /^Run/ })).toHaveCount(0);
  // A question's own SQL has no Run either.
  await expect(page.locator("section").filter({ hasText: "Exercise 1" }).getByRole("button", { name: /^Run/ })).toHaveCount(0);

  // The code box runs the answer against the task's tables.
  const written = page.locator("section").filter({ hasText: "Exercise 3" });
  await written.getByRole("textbox").fill("SELECT name FROM staff WHERE team = 'Sales' ORDER BY name;");
  await written.getByRole("button", { name: "Run your code" }).click();
  const answer = written.getByRole("status", { name: "Run output" }).getByRole("table");
  await expect(answer.getByRole("row")).toHaveCount(3, { timeout: 30_000 });
  await expect(answer).toContainText("Ana");
  await expect(answer).toContainText("Cara");
  await expect(answer).not.toContainText("Ben");
});

test("TypeScript runs in the browser once its types are removed", async ({ page, context }) => {
  test.setTimeout(60_000);
  const user = await signInFreshUser(context);
  await open(page, "/tracks/new");
  await page.getByText("Skill", { exact: true }).click();
  await page.getByLabel("What do you want to learn?").fill("TypeScript basics");
  await page.getByText("Beginner", { exact: true }).click();
  await page.getByText("7 days", { exact: true }).click();
  await page.getByRole("button", { name: "Create track" }).click();
  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  await page.getByRole("main").getByRole("listitem").first().getByRole("link").click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Start lesson" }).click();
  await expect(page.getByRole("heading", { name: "Practice" })).toBeVisible();

  const fence = "```";
  const tsBlock = (filename: string, code: string, out: string) => ({ language: "typescript", filename, code, output: out, result: null, setup: null });
  const lesson = {
    title: "Types",
    minutes: 10,
    sections: [
      {
        heading: "Interfaces",
        paragraphs: ["An interface names a shape."],
        blocks: [
          tsBlock("person.ts", "interface Person { name: string }\nconst ana: Person = { name: 'Ana' };\nconsole.log(ana.name.toUpperCase());", "ANA"),
          tsBlock("broken.ts", "const x: = 1;", "1"),
        ],
        figure: null,
      },
      { heading: "More", paragraphs: ["That's all."], blocks: [], figure: null },
    ],
    exercises: [
      {
        type: "multiple_choice",
        question: "What does this print?",
        code: { language: "typescript", filename: "guess.ts", code: "const n: number = 2;\nconsole.log(n * 2);" },
        choices: ["`4`", "`2`", "`22`"],
        answerIndex: 0,
        explanation: "2 times 2 is 4.",
      },
      {
        type: "multiple_choice",
        question: "What does an interface describe?",
        code: null,
        choices: ["A shape", "A loop", "A file"],
        answerIndex: 0,
        explanation: "An interface names a shape.",
      },
      {
        type: "open",
        question: "Write a typed function `double(n: number)` and log `double(4)`.",
        code: null,
        hint: null,
        sampleAnswer: `${fence}typescript\nconst double = (n: number): number => n * 2;\nconsole.log(double(4));\n${fence}`,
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

  // The example runs and matches, and the bar says types aren't checked.
  const person = main.getByRole("figure").filter({ hasText: "person.ts" });
  await expect(person).toContainText("Types aren't checked");
  await person.getByRole("button", { name: "Run person.ts" }).click();
  await expect(person.getByRole("status", { name: "Run output" })).toContainText("Matches the expected output");

  // A syntax error says where it is.
  const broken = main.getByRole("figure").filter({ hasText: "broken.ts" });
  await broken.getByRole("button", { name: "Run broken.ts" }).click();
  await expect(broken.getByRole("status", { name: "Run output" })).toContainText(/SyntaxError: .*\(1:\d+\)/);

  // A question's own TypeScript has no Run button.
  await expect(page.locator("section").filter({ hasText: "Exercise 1" }).getByRole("button", { name: /^Run/ })).toHaveCount(0);

  // The code box runs a typed answer.
  const written = page.locator("section").filter({ hasText: "Exercise 3" });
  await written.getByRole("textbox").fill("const double = (n: number): number => n * 2;\nconsole.log(double(4));");
  await written.getByRole("button", { name: "Run your code" }).click();
  await expect(written.getByRole("status", { name: "Run output" })).toContainText("8");
});
