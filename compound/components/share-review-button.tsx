"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMonth } from "@/lib/money/summary";
import { shareFileName } from "@/lib/review/share";

/**
 * "Share your year" (period "2026") or "Share your month" (period "2026-12"): fetches the
 * review's image (GET /api/review/year/image or /api/review/month/image) and opens the
 * share sheet on a phone, or downloads it everywhere else.
 */
export function ShareReviewButton({ period }: { period: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const year = period.length === 4;
  const src = year ? `/api/review/year/image?year=${period}` : `/api/review/month/image?month=${period}`;
  const title = `My ${year ? period : formatMonth(period)} in Compound`;

  async function share() {
    setState("busy");
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`Image failed: ${response.status}`);
      const blob = await response.blob();
      const file = new File([blob], shareFileName(period), { type: "image/png" });
      if (!(await shareSheet(file, title))) download(blob, file.name);
      setState("idle");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button variant="outline" size="sm" onClick={share} disabled={state === "busy"}>
        <Share2 aria-hidden />
        {state === "busy" ? "Making your image…" : year ? "Share your year" : "Share your month"}
      </Button>
      {/* Always there, so screen readers announce the error; out of the layout until it has one. */}
      <p role="status" className={state === "error" ? "text-sm text-muted-foreground" : "sr-only"}>
        {state === "error" ? "Couldn't make the image. Try again in a moment." : ""}
      </p>
    </div>
  );
}

/**
 * The share sheet, on touch screens that can share files. True once it opened
 * (shared or closed by the user); false where there's none, so it downloads.
 */
async function shareSheet(file: File, title: string): Promise<boolean> {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (!touch || !navigator.canShare?.({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file], title });
    return true;
  } catch (error) {
    // Closing the sheet is fine; anything else falls back to a download.
    return error instanceof DOMException && error.name === "AbortError";
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
