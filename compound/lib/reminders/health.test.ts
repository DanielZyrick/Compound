import { describe, expect, it } from "vitest";
import { checkIsLate, HOURLY_CHECK_MAX_GAP_HOURS } from "./health";

const at = (iso: string) => new Date(iso);

describe("checkIsLate", () => {
  it("allows up to 2 hours since the last check: one missed call is fine", () => {
    expect(HOURLY_CHECK_MAX_GAP_HOURS).toBe(2);
    expect(checkIsLate(at("2026-12-24T10:07:00Z"), at("2026-12-24T10:08:00Z"))).toBe(false);
    expect(checkIsLate(at("2026-12-24T10:07:00Z"), at("2026-12-24T12:06:59Z"))).toBe(false);
    expect(checkIsLate(at("2026-12-24T10:07:00Z"), at("2026-12-24T12:07:00Z"))).toBe(false);
  });

  it("is late past 2 hours: two missed calls in a row", () => {
    expect(checkIsLate(at("2026-12-24T10:07:00Z"), at("2026-12-24T12:07:01Z"))).toBe(true);
    expect(checkIsLate(at("2026-12-23T10:07:00Z"), at("2026-12-24T10:07:00Z"))).toBe(true);
  });

  it("is late when no check has ever come", () => {
    expect(checkIsLate(null, at("2026-12-24T10:07:00Z"))).toBe(true);
  });
});
