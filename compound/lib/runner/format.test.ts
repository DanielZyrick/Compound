import { describe, expect, it } from "vitest";
// The runner's formatting is plain JavaScript in public/runner/, served as-is to the worker.
import { formatArgs, formatValue, MAX_OUTPUT } from "@/public/runner/format.js";

describe("formatValue", () => {
  it("prints strings as they are at the top level, like console.log", () => {
    expect(formatValue("READ > PRACTISE > REVIEW")).toBe("READ > PRACTISE > REVIEW");
    expect(formatValue("")).toBe("");
  });

  it("prints numbers, booleans and the empty values the way Node does", () => {
    expect([1.5, -0, NaN, true, null, undefined, BigInt(10)].map(formatValue)).toEqual(["1.5", "-0", "NaN", "true", "null", "undefined", "10n"]);
  });

  it("prints arrays and objects with Node's spacing, and quotes strings inside them", () => {
    expect(formatValue([1, 2, 3])).toBe("[ 1, 2, 3 ]");
    expect(formatValue(["ana", "ben"])).toBe("[ 'ana', 'ben' ]");
    expect(formatValue({ name: "Ana", age: 30 })).toBe("{ name: 'Ana', age: 30 }");
    expect(formatValue({ "first-name": "Ana" })).toBe("{ 'first-name': 'Ana' }");
    expect(formatValue([])).toBe("[]");
    expect(formatValue({})).toBe("{}");
    expect(formatValue(["it's"])).toBe("[ 'it\\'s' ]");
  });

  it("stops at Node's depth of 2 and marks a circular reference", () => {
    expect(formatValue({ a: { b: { c: { d: 1 } } } })).toBe("{ a: { b: { c: [Object] } } }");
    expect(formatValue([[[[1]]]])).toBe("[ [ [ [Array] ] ] ]");
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;
    expect(formatValue(loop)).toBe("{ name: 'loop', self: [Circular] }");
  });

  it("prints functions, maps, sets, dates and errors", () => {
    expect(formatValue(function greet() {})).toBe("[Function: greet]");
    expect(formatValue(new Map([["a", 1]]))).toBe("Map(1) { 'a' => 1 }");
    expect(formatValue(new Set([1, 2]))).toBe("Set(2) { 1, 2 }");
    expect(formatValue(new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
    expect(formatValue(new TypeError("x is not a function"))).toBe("TypeError: x is not a function");
  });
});

describe("formatArgs", () => {
  it("joins console.log's arguments with spaces", () => {
    expect(formatArgs([1, "read", ["a"]])).toBe("1 read [ 'a' ]");
    expect(formatArgs([])).toBe("");
  });

  it("has an output cap big enough for any lesson example", () => {
    expect(MAX_OUTPUT).toBeGreaterThanOrEqual(10_000);
  });
});
