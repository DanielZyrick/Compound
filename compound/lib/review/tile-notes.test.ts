import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/money/amount";
import { countNote, moneyNote } from "./tile-notes";

describe("countNote", () => {
  it("says how much it went up or down", () => {
    expect(countNote(5, 2, "the week before")).toBe("+3 on the week before");
    expect(countNote(2, 5, "the week before")).toBe("−3 on the week before");
    expect(countNote(4, 0, "this point last month")).toBe("+4 on this point last month");
  });

  it("says same for the same number", () => {
    expect(countNote(7, 7, "the year before")).toBe("Same as the year before");
  });

  it("says nothing when both are 0", () => {
    expect(countNote(0, 0, "the year before")).toBeNull();
  });
});

describe("moneyNote", () => {
  it("says more or less, never better or worse", () => {
    expect(moneyNote(150_00, 100_00, "the week before", "PHP")).toBe(`${formatMoney(50_00, "PHP")} more than the week before`);
    expect(moneyNote(100_00, 150_00, "the week before", "PHP")).toBe(`${formatMoney(50_00, "PHP")} less than the week before`);
  });

  it("says same for the same amount, and nothing when both are 0", () => {
    expect(moneyNote(100_00, 100_00, "the month before", "PHP")).toBe("Same as the month before");
    expect(moneyNote(0, 0, "the month before", "PHP")).toBeNull();
  });
});
