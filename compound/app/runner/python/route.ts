import { pythonRunnerContentSecurityPolicy, RUNNER_PATH } from "@/lib/security/headers";

/**
 * The Python runner's first script (lib/runner/run.ts starts a worker here).
 * A worker follows the security policy sent with its first script, and
 * everything it imports runs under that policy. So this only imports the
 * real worker (public/runner/python-worker.js) and sends a policy that lets
 * it fetch Pyodide's files and nothing else. The policy names this site's
 * address (production or a preview), taken from the request.
 */
export function GET(request: Request) {
  const origin = new URL(request.url).origin;
  return new Response(`import "${RUNNER_PATH}/python-worker.js";\n`, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Content-Security-Policy": pythonRunnerContentSecurityPolicy(origin),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
