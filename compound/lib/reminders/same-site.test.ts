import { describe, expect, it } from "vitest";
import { fromThisSite, refuseButtonRequest } from "./same-site";

const request = (headers: Record<string, string>) => new Request("https://compound.test/api/reminders/done", { method: "POST", headers });

describe("fromThisSite", () => {
  it("accepts this site's Origin, or none, and refuses any other", () => {
    expect(fromThisSite(request({ host: "compound.test", origin: "https://compound.test" }))).toBe(true);
    expect(fromThisSite(request({ host: "compound.test" }))).toBe(true);
    expect(fromThisSite(request({ host: "compound.test", origin: "https://evil.test" }))).toBe(false);
    expect(fromThisSite(request({ host: "compound.test", origin: "null" }))).toBe(false);
  });
});

describe("refuseButtonRequest", () => {
  it("answers 403 from another site and 415 without JSON", () => {
    expect(refuseButtonRequest(request({ host: "compound.test", origin: "https://evil.test", "content-type": "application/json" }))?.status).toBe(403);
    expect(refuseButtonRequest(request({ host: "compound.test", "content-type": "text/plain" }))?.status).toBe(415);
    expect(refuseButtonRequest(request({ host: "compound.test", "content-type": "application/json" }))).toBeNull();
  });
});
