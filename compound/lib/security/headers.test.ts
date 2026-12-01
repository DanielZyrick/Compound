import { describe, expect, it } from "vitest";
import {
  AVATAR_HOSTS,
  contentSecurityPolicy,
  PYODIDE_PATH,
  PYTHON_RUNNER_PATH,
  pythonRunnerContentSecurityPolicy,
  RUNNER_PATH,
  runnerContentSecurityPolicy,
  securityHeaders,
  SIGN_IN_HOSTS,
} from "./headers";
import { RUNNERS } from "@/lib/runner/run";

/** The policy as { directive: sources }. */
function directives(policy: string) {
  return Object.fromEntries(
    policy.split("; ").map((part) => {
      const [name, ...sources] = part.split(" ");
      return [name, sources];
    }),
  );
}

describe("contentSecurityPolicy", () => {
  const production = directives(contentSecurityPolicy({ isDev: false }));
  const dev = directives(contentSecurityPolicy({ isDev: true }));

  it("only allows eval in development", () => {
    expect(production["script-src"]).not.toContain("'unsafe-eval'");
    expect(dev["script-src"]).toContain("'unsafe-eval'");
  });

  it("keeps everything else on this site, and can't be framed", () => {
    expect(production["default-src"]).toEqual(["'self'"]);
    expect(production["connect-src"]).toEqual(["'self'"]);
    expect(production["frame-ancestors"]).toEqual(["'none'"]);
    expect(production["object-src"]).toEqual(["'none'"]);
  });

  it("lets avatars load and sign-in forms reach Google and GitHub", () => {
    for (const host of AVATAR_HOSTS) expect(production["img-src"]).toContain(host);
    for (const host of SIGN_IN_HOSTS) expect(production["form-action"]).toContain(host);
  });

  it("upgrades http links only in production", () => {
    expect(production).toHaveProperty("upgrade-insecure-requests");
    expect(dev).not.toHaveProperty("upgrade-insecure-requests");
  });
});

describe("runnerContentSecurityPolicy", () => {
  const runner = directives(runnerContentSecurityPolicy());

  it("lets the code runner build code from text, and nothing more than the app allows", () => {
    expect(runner["script-src"]).toEqual(["'self'", "'unsafe-eval'"]);
    expect(runner["script-src"]).not.toContain("'unsafe-inline'");
  });

  it("takes away the network and everything else", () => {
    expect(runner["default-src"]).toEqual(["'none'"]);
    expect(runner["connect-src"]).toEqual(["'none'"]);
    expect(runner["worker-src"]).toEqual(["'none'"]);
  });

  it("covers every runner, and only the runners", () => {
    for (const { url } of Object.values(RUNNERS)) expect(url.startsWith(`${RUNNER_PATH}/`)).toBe(true);
    expect(RUNNERS.python.url).toBe(PYTHON_RUNNER_PATH);
    // The app's own policy still forbids eval in production.
    expect(directives(contentSecurityPolicy({ isDev: false }))["script-src"]).not.toContain("'unsafe-eval'");
  });
});

describe("pythonRunnerContentSecurityPolicy", () => {
  const python = directives(pythonRunnerContentSecurityPolicy("https://compound.example"));

  it("allows WebAssembly but not eval", () => {
    expect(python["script-src"]).toEqual(["'self'", "'wasm-unsafe-eval'"]);
  });

  it("lets Python fetch only Pyodide's own folder of this site", () => {
    expect(python["connect-src"]).toEqual([`https://compound.example${PYODIDE_PATH}`]);
    expect(PYODIDE_PATH).toBe("/runner/pyodide/"); // the trailing slash makes it a folder, not one file
    expect(python["default-src"]).toEqual(["'none'"]);
  });
});

describe("securityHeaders", () => {
  it("sends every header once", () => {
    const keys = securityHeaders({ isDev: false }).map((h) => h.key);
    expect(keys).toEqual([
      "Content-Security-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "X-Frame-Options",
    ]);
  });
});
