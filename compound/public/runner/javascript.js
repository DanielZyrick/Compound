// Runs a learner's JavaScript off the page, in a Web Worker, and sends back
// what it printed. Started by lib/runner/run.ts, one fresh worker per run.
//
// Safety: a worker can't touch the page, its cookies or the session. This
// file is served with its own Content Security Policy (lib/security/headers.ts,
// runnerContentSecurityPolicy): it may build code from text (needed to run
// the learner's code) but may not open any network connection. The page
// stops the worker after a few seconds, so an endless loop can't hang it.
import { formatArgs, MAX_OUTPUT } from "./format.js";

// Taken before any learner code runs, so it can't swap them out.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const post = self.postMessage.bind(self);
const realSetTimeout = self.setTimeout.bind(self);
const realClearTimeout = self.clearTimeout.bind(self);
const realSetInterval = self.setInterval.bind(self);
const realClearInterval = self.clearInterval.bind(self);

/** @type {{ stream: "out" | "err"; text: string }[]} */
const lines = [];
let size = 0;
let truncated = false;
let sent = false;
let mainDone = false;
/** Timers still to fire. Like Node, the run ends when the code and its timers are done. */
const pending = new Set();

function send(error) {
  if (sent) return;
  sent = true;
  post({ type: "result", lines, truncated, error });
}

function fail(error) {
  send(error instanceof Error ? `${error.name}: ${error.message}` : `Uncaught ${formatArgs([error])}`);
}

// Called when the code or a timer finishes. The result is sent on the next
// turn, not now: promise callbacks still waiting to run (the code after an
// `await` on a timer) must print first, as they would in Node. A timer they
// start in the meantime keeps the run going.
function finishIfDone() {
  if (!mainDone || pending.size > 0) return;
  realSetTimeout(() => {
    if (mainDone && pending.size === 0) send(null);
  }, 0);
}

const write = (stream) => (...args) => {
  if (truncated) return;
  const text = formatArgs(args);
  size += text.length + 1;
  if (size > MAX_OUTPUT) {
    truncated = true;
    return;
  }
  lines.push({ stream, text });
};
console.log = console.info = console.debug = write("out");
console.warn = console.error = write("err");

// A callback that throws ends the run with its error, as an uncaught error would in Node.
const guarded = (fn, args) => {
  try {
    if (typeof fn === "function") fn(...args);
  } catch (error) {
    fail(error);
  }
};

self.setTimeout = (fn, ms, ...args) => {
  const id = realSetTimeout(() => {
    pending.delete(id);
    guarded(fn, args);
    finishIfDone();
  }, ms);
  pending.add(id);
  return id;
};
self.clearTimeout = (id) => {
  realClearTimeout(id);
  pending.delete(id);
  finishIfDone();
};
// An interval keeps the run going until it's cleared (or the page stops it).
self.setInterval = (fn, ms, ...args) => {
  const id = realSetInterval(() => guarded(fn, args), ms);
  pending.add(id);
  return id;
};
self.clearInterval = (id) => {
  realClearInterval(id);
  pending.delete(id);
  finishIfDone();
};
self.onunhandledrejection = (event) => {
  event.preventDefault();
  fail(event.reason);
};

// Nothing to load: ready straight away (lib/runner/run.ts starts the time limit on "ready").
post({ type: "ready" });

self.onmessage = async (event) => {
  const code = String(event.data?.code ?? "");
  try {
    if (/^\s*import\s[\s\S]*?from\s|^\s*import\s*["']|^\s*export\s/m.test(code)) {
      throw new SyntaxError("import and export don't work here: the code runs on its own, without other files or packages.");
    }
    // Top-level await works, as it does in a Node module.
    await new AsyncFunction(code)();
  } catch (error) {
    fail(error);
    return;
  }
  mainDone = true;
  finishIfDone();
};
