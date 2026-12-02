import { format } from "node:util";
import { describe, expect, it } from "vitest";
// The runner's formatting is plain JavaScript in public/runner/, served as-is to the worker.
import { formatArgs, formatValue, MAX_OUTPUT } from "@/public/runner/format.js";

// The truth is Node itself: Vitest runs on Node, so each case is printed by
// Node's own util.format (what console.log uses) and by the runner, and the
// two must be identical, character for character.

class Person {
  name: string;
  constructor(name: string) {
    this.name = name;
  }
}
class Animal {}
class Dog extends Animal {}

const loop: Record<string, unknown> = { name: "loop" };
loop.self = loop;

const CASES: Record<string, unknown[]> = {
  "a plain string": ["READ > PRACTISE > REVIEW"],
  "several arguments": [1, "read", ["a"], true, null, undefined],
  numbers: [[0.1 + 0.2, -0, 1e21, 1.5, NaN, Infinity, BigInt(10)]],
  "a short array": [[1, 2, 3, 4, 5, 6]],
  "seven numbers: grouped": [[1, 2, 3, 4, 5, 6, 7]],
  "ten numbers: grouped and right-aligned": [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]],
  "101 numbers: 100, then '... 1 more item'": [Array.from({ length: 101 }, (_, i) => i)],
  "250 numbers": [Array.from({ length: 250 }, (_, i) => i * 3)],
  "strings: grouped and left-aligned": [Array.from({ length: 12 }, (_, i) => `item${i}`)],
  "words of different lengths: one per line": [["apple", "banana", "cherry", "date", "elderberry", "fig", "grape", "honeydew"]],
  "mixed numbers and strings": [[1, "a", 2, "b", 3, "c", 4, "d"]],
  "a class instance": [new Person("Ana")],
  "class instances in an array": [[new Person("Ana"), new Person("Ben")]],
  "an empty class instance": [new Animal()],
  "a class itself, and one that extends another": [Person, Dog, [Person]],
  "quotes: ' then \" then `": [["it's", 'say "hi"', `both ' and "`, "plain"]],
  "escapes": [["line\nbreak", "tab\there", "back\\slash"]],
  "keys that need quotes": [{ "first-name": "Ana", ok: 1, "2x": 2 }],
  "a short object": [{ name: "Ana", age: 30 }],
  "an object too long for one line": [{ firstName: "Ana", lastName: "Reyes", city: "Manila", country: "Philippines", job: "Engineer" }],
  "objects in an array, too long together": [[{ name: "Ana", age: 30 }, { name: "Ben", age: 41 }, { name: "Cara", age: 25 }]],
  "nesting past depth 2": [{ a: { b: { c: { d: 1 } } } }],
  "arrays nesting past depth 2": [[[1, [2, [3, [4]]]]]],
  "a nested object that breaks inside": [{ user: { firstName: "Ana", lastName: "Reyes", city: "Manila", country: "Philippines" }, ok: true }],
  "Map and Set": [new Map<string, unknown>([["a", 1], ["b", { c: 2 }]]), new Set<unknown>([1, "two", [3]])],
  "empty Map, Set, array and object": [new Map(), new Set(), [], {}],
  "a value that contains itself": [loop],
  "getters and setters": [{ get x() { return 1; }, set y(_v: number) {}, get z() { return 1; }, set z(_v: number) {} }],
  "holes in an array": [[1, , , 4, , 6]],
  "an object with no prototype": [Object.assign(Object.create(null), { a: 1 })],
  functions: [function greet() {}, () => {}, [function () {}]],
  "a date and a regular expression": [new Date("2026-12-01T00:00:00Z"), /ab+c/gi],
  "an array with extra keys": [Object.assign([1, 2], { total: 3 })],
  "%s %d %i %f %j %%": ["%s is %d years, %i, %f, %j %%", "Ana", 30.5, 41.9, "2.5", { a: 1 }],
  "%s with an array, an object and a number": ["%s | %s | %s | %s", [1, [2, [3]]], { a: { b: 1 } }, -0, BigInt(5)],
  "%s with an object that has its own toString": ["%s", { toString: () => "custom" }],
  "%O and %o": ["%O / %o", { a: [1, 2] }, [1]],
  "%o shows hidden properties": ["%o", Object.defineProperty({ a: 1 }, "secret", { value: 2, enumerable: false })],
  "%o with an empty array and a nested one": ["%o %o", [], [[1], { b: 2 }]],
  "%c is dropped": ["%cstyled", "color: red"],
  "more arguments than placeholders": ["%s:", "a", "b", 3, { c: 1 }],
  "fewer arguments than placeholders": ["%s and %s", "one"],
  "a % that isn't a placeholder": ["100% sure", 1],
};

describe("formatArgs prints exactly what Node's console.log prints", () => {
  for (const [name, args] of Object.entries(CASES)) {
    it(name, () => {
      expect(formatArgs(args)).toBe(format(...args));
    });
  }
});

describe("formatValue", () => {
  it("prints a string as it is, and anything else inspected", () => {
    expect(formatValue("hi")).toBe("hi");
    expect(formatValue(["hi"])).toBe("[ 'hi' ]");
  });

  it("prints an error as its name and message (Node adds a stack trace that wouldn't match anything)", () => {
    expect(formatValue(new TypeError("x is not a function"))).toBe("TypeError: x is not a function");
  });
});

describe("MAX_OUTPUT", () => {
  it("is big enough for any lesson example", () => {
    expect(MAX_OUTPUT).toBeGreaterThanOrEqual(10_000);
  });
});
