import { Download } from "lucide-react";

/**
 * "Download CSV" on the month and year views: a plain link to the export route
 * (app/api/money/export; a file, not a page), so the browser downloads it.
 * Screen readers also hear which period.
 */
export function CsvLink({ href, period }: { href: string; period: string }) {
  return (
    <a href={href} download className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
      <Download aria-hidden className="size-3.5" />
      Download CSV<span className="sr-only"> of {period}</span>
    </a>
  );
}
