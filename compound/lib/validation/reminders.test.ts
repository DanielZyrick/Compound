import { describe, expect, it } from "vitest";
import { isPushServiceUrl, markDoneSchema, pushServiceOf, pushSubscriptionSchema, reminderHourSchema } from "./reminders";

const keys = { p256dh: "B".repeat(87), auth: "a1_-".repeat(5) + "AA" };

describe("pushServiceOf", () => {
  it("names who runs each push service, and nothing for any other address", () => {
    expect(pushServiceOf("https://fcm.googleapis.com/fcm/send/abc:def")).toBe("Google");
    expect(pushServiceOf("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe("Mozilla");
    expect(pushServiceOf("https://web.push.apple.com/QGx3abc")).toBe("Apple");
    expect(pushServiceOf("https://wns2-par02p.notify.windows.com/w/?token=abc")).toBe("Microsoft");
    expect(pushServiceOf("https://fcm.googleapis.com.evil.example/x")).toBeNull();
    expect(pushServiceOf("http://fcm.googleapis.com/fcm/send/abc")).toBeNull();
    expect(pushServiceOf("not a url")).toBeNull();
  });
});

describe("isPushServiceUrl", () => {
  it("accepts the browsers' push services", () => {
    expect(isPushServiceUrl("https://fcm.googleapis.com/fcm/send/abc:def")).toBe(true);
    expect(isPushServiceUrl("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isPushServiceUrl("https://web.push.apple.com/QGx3abc")).toBe(true);
    expect(isPushServiceUrl("https://wns2-par02p.notify.windows.com/w/?token=abc")).toBe(true);
  });

  it("refuses anywhere else, so the server can't be pointed at other addresses", () => {
    expect(isPushServiceUrl("https://example.com/push")).toBe(false);
    expect(isPushServiceUrl("https://localhost/api/account/export")).toBe(false);
    expect(isPushServiceUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isPushServiceUrl("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(isPushServiceUrl("https://evilnotify.windows.com/x")).toBe(false);
  });

  it("refuses plain http, other ports, passwords and non-URLs", () => {
    expect(isPushServiceUrl("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPushServiceUrl("https://fcm.googleapis.com:8443/fcm/send/abc")).toBe(false);
    expect(isPushServiceUrl("https://user:pw@fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPushServiceUrl("not a url")).toBe(false);
  });
});

describe("pushSubscriptionSchema", () => {
  it("accepts what a browser sends", () => {
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", expirationTime: null, keys };
    expect(pushSubscriptionSchema.parse(sub)).toEqual({ endpoint: sub.endpoint, keys });
  });

  it("refuses keys that aren't base64url, or are far too long", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(pushSubscriptionSchema.safeParse({ endpoint, keys: { ...keys, auth: "not base64!" } }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint, keys: { ...keys, p256dh: "A".repeat(500) } }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint }).success).toBe(false);
  });
});

describe("reminderHourSchema", () => {
  it("takes an hour from 0 to 23, or null for off", () => {
    expect(reminderHourSchema.parse({ hour: 20 })).toEqual({ hour: 20 });
    expect(reminderHourSchema.parse({ hour: null })).toEqual({ hour: null });
    expect(reminderHourSchema.safeParse({ hour: 24 }).success).toBe(false);
    expect(reminderHourSchema.safeParse({ hour: 8.5 }).success).toBe(false);
    expect(reminderHourSchema.safeParse({ hour: "20" }).success).toBe(false);
  });
});

describe("markDoneSchema", () => {
  const habitId = "0b6c1f1e-8d6a-4c55-9a3f-2f4f7c1d9e10";

  it("ticks by default, and unticks with done: false (the Undo button)", () => {
    expect(markDoneSchema.parse({ habitId, date: "2026-12-13" })).toEqual({ habitId, date: "2026-12-13", done: true });
    expect(markDoneSchema.parse({ habitId, date: "2026-12-13", done: false })).toEqual({ habitId, date: "2026-12-13", done: false });
  });

  it("refuses anything that isn't a habit id, a date and true or false", () => {
    expect(markDoneSchema.safeParse({ habitId, date: "2026-12-13", done: "false" }).success).toBe(false);
    expect(markDoneSchema.safeParse({ habitId, date: "2026-12-13", done: 0 }).success).toBe(false);
    expect(markDoneSchema.safeParse({ habitId: "gym", date: "2026-12-13" }).success).toBe(false);
    expect(markDoneSchema.safeParse({ habitId, date: "13/12/2026" }).success).toBe(false);
  });
});
