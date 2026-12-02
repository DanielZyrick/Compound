import { afterEach, describe, expect, it, vi } from "vitest";

// Its own file: the failing import is mocked for the whole module graph.

describe("stripTypes when sucrase can't load", () => {
  afterEach(() => {
    vi.doUnmock("sucrase");
    vi.resetModules();
  });

  it("returns an error to show instead of throwing (offline, or a deploy replaced the file)", async () => {
    vi.resetModules();
    vi.doMock("sucrase", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const { stripTypes } = await import("./typescript");
    await expect(stripTypes("const x: number = 1;")).resolves.toEqual({
      code: null,
      error: "TypeScript couldn't load. Check your connection and try again.",
    });
  });
});
