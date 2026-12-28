// The notification buttons' routes (/api/reminders/done and /snooze) are called
// by the service worker with the session cookie. Cross-site requests can't get
// there signed in: the cookie is SameSite=Lax, a JSON body needs a CORS
// preflight these routes never allow, and the Origin, when the browser sends
// one, must be this site.

/** True without an Origin header (some browsers leave it out), or when it names this site. */
export function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false; // "null" (a sandboxed page) or anything else that isn't an address
  }
}

/** 403 from another site, 415 without JSON; null when the request may go on. */
export function refuseButtonRequest(request: Request): Response | null {
  if (!fromThisSite(request)) return Response.json({ error: "Not allowed." }, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "Send JSON." }, { status: 415 });
  }
  return null;
}
