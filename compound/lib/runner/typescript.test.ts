import { describe, expect, it } from "vitest";
import { stripTypes } from "./typescript";

// Runs the stripped code the way the JavaScript runner would, to see it works.
async function run(source: string): Promise<string[]> {
  const stripped = await stripTypes(source);
  if (stripped.error !== null) throw new Error(stripped.error);
  const printed: string[] = [];
  new Function("console", stripped.code)({ log: (...args: unknown[]) => printed.push(args.join(" ")) });
  return printed;
}

describe("stripTypes", () => {
  it("removes annotations, interfaces, generics and casts, leaving code that runs", async () => {
    const source = `
interface User { name: string; age: number }
function oldest<T extends User>(users: T[]): T {
  return users.reduce((a, b) => (a.age >= b.age ? a : b));
}
const people: User[] = [{ name: "Ana", age: 30 }, { name: "Ben", age: 41 }];
const name = (oldest(people) as User).name;
console.log(name);`;
    expect(await run(source)).toEqual(["Ben"]);
  });

  it("turns an enum into a value, as TypeScript does", async () => {
    expect(await run("enum Size { Small, Large }\nconsole.log(Size.Large, Size[0]);")).toEqual(["1 Small"]);
  });

  it("leaves modern JavaScript as it is", async () => {
    const stripped = await stripTypes("const total = [1, 2]?.at(-1) ?? 0;");
    expect(stripped.code).toContain("?.at(-1) ?? 0");
  });

  it("doesn't check types, like Node and most tools: it only drops them", async () => {
    expect(await run('const x: number = "not a number" as any;\nconsole.log(typeof x);')).toEqual(["string"]);
  });

  it("reports a syntax error with where it is", async () => {
    const stripped = await stripTypes("const x: = 1;");
    expect(stripped.code).toBeNull();
    expect(stripped.error).toMatch(/^SyntaxError: .*\(1:\d+\)/);
  });
});
