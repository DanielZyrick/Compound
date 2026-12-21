import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

// Links styled as buttons use buttonVariants directly, so its classes must
// already be merged: an outline with the base's transparent border showed none.
describe("buttonVariants", () => {
  it("keeps only the outline's border colour", () => {
    const classes = buttonVariants({ variant: "outline" }).split(" ");
    expect(classes).toContain("border-border");
    expect(classes).not.toContain("border-transparent");
  });

  it("keeps only the small size's radius", () => {
    const classes = buttonVariants({ variant: "outline", size: "sm" }).split(" ");
    expect(classes).toContain("rounded-[min(var(--radius-md),12px)]");
    expect(classes).not.toContain("rounded-lg");
  });

  it("keeps the transparent border where the variant has no border of its own", () => {
    expect(buttonVariants().split(" ")).toContain("border-transparent");
    expect(buttonVariants({ variant: "ghost" }).split(" ")).toContain("border-transparent");
  });

  it("lets a className passed in win", () => {
    const classes = buttonVariants({ variant: "outline", className: "mt-4 rounded-full" }).split(" ");
    expect(classes).toContain("mt-4");
    expect(classes).toContain("rounded-full");
    expect(classes).not.toContain("rounded-lg");
  });
});
