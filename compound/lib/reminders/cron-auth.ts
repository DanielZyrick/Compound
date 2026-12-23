import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Checks a scheduler's request: `Authorization: Bearer <CRON_SECRET>`. Null when
 * it's allowed, otherwise the response to send: 503 when CRON_SECRET isn't set
 * (every request is refused), 401 for a missing or wrong secret.
 */
export function refuseCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Reminders aren't set up." }, { status: 503 });
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  return null;
}

/** Compares in constant time (hashing first makes the lengths equal), so timing can't reveal the secret. */
function sameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
