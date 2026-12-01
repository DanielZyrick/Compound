import { describe, expect, it } from "vitest";
import { printedText, runnerFor, RUNNERS } from "./run";

describe("runnerFor", () => {
  it("runs JavaScript under its usual names, whatever the case or spacing", () => {
    expect(["javascript", "JS", " js ", "mjs"].map(runnerFor)).toEqual(["javascript", "javascript", "javascript", "javascript"]);
  });

  it("runs Python under its usual names", () => {
    expect(["python", "Python3", "py"].map(runnerFor)).toEqual(["python", "python", "python"]);
  });

  it("has no runner for other languages yet, so they show no Run button", () => {
    expect(["sql", "typescript", "bash", "", null, undefined].map(runnerFor)).toEqual([null, null, null, null, null, null]);
  });

  it("keeps every runner under /runner/, where its own security policy applies", () => {
    for (const { url } of Object.values(RUNNERS)) expect(url).toMatch(/^\/runner\/[\w-]+(\.js)?$/);
  });

  it("keeps Python loaded between runs, and gives JavaScript a fresh worker each time", () => {
    expect(RUNNERS.python.keepWarm).toBe(true);
    expect(RUNNERS.javascript.keepWarm).toBe(false);
  });
});

describe("printedText", () => {
  it("joins printed lines, errors included, as one text to compare", () => {
    expect(
      printedText([
        { stream: "out", text: "1 read" },
        { stream: "err", text: "careful" },
      ]),
    ).toBe("1 read\ncareful");
    expect(printedText([])).toBe("");
  });
});
