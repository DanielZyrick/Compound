import { describe, expect, it } from "vitest";
import { plural } from "./utils";

describe("plural", () => {
  it("uses the single word for exactly one", () => {
    expect(plural(1, "reading")).toBe("1 reading");
  });

  it("adds an s for any other count, zero included", () => {
    expect(plural(0, "lesson")).toBe("0 lessons");
    expect(plural(11, "lesson")).toBe("11 lessons");
  });

  it("takes an irregular plural", () => {
    expect(plural(2, "person", "people")).toBe("2 people");
    expect(plural(1, "person", "people")).toBe("1 person");
  });
});
