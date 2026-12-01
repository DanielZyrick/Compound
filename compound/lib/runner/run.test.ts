import { describe, expect, it } from "vitest";
import { printedText, runnerFor, RUNNERS } from "./run";

describe("runnerFor", () => {
  it("runs JavaScript under its usual names, whatever the case or spacing", () => {
    expect(["javascript", "JS", " js ", "mjs"].map(runnerFor)).toEqual(["javascript", "javascript", "javascript", "javascript"]);
  });

  it("has no runner for other languages yet, so they show no Run button", () => {
    expect(["python", "sql", "typescript", "bash", "", null, undefined].map(runnerFor)).toEqual([null, null, null, null, null, null, null]);
  });

  it("keeps every runner under /runner/, where its own security policy applies", () => {
    for (const path of Object.values(RUNNERS)) expect(path).toMatch(/^\/runner\/[\w-]+\.js$/);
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
