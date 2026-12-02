// TypeScript can't run as it is: its types are removed first (with sucrase),
// on the page, and the JavaScript that's left runs in the JavaScript runner.
// Removing types is text in, text out (no eval), so the page's own security
// policy is enough. sucrase is loaded only when a TypeScript Run is pressed.
// Like Node and most tools, this doesn't check the types: it only drops them.

export type Stripped = { code: string; error: null } | { code: null; error: string };

export async function stripTypes(code: string): Promise<Stripped> {
  // Loading can fail (offline, or a new deploy replaced the file): that's an
  // error to show, never a crash of the page.
  let transform: typeof import("sucrase").transform;
  try {
    ({ transform } = await import("sucrase"));
  } catch {
    return { code: null, error: "TypeScript couldn't load. Check your connection and try again." };
  }
  try {
    // Only the TypeScript transform: modern JavaScript is left as it is.
    const result = transform(code, { transforms: ["typescript"], disableESTransforms: true });
    return { code: result.code, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // e.g. "Error transforming 'x': Unexpected token (2:7)" → "SyntaxError: Unexpected token (2:7)"
    return { code: null, error: `SyntaxError: ${message.replace(/^Error transforming[^:]*:\s*/, "")}` };
  }
}
