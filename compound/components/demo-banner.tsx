import { Eye } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/dal";
import { DEMO_LIFETIME_HOURS } from "@/lib/demo/data";
import { leaveDemo } from "@/lib/demo/actions";

/**
 * A strip at the bottom of every page while someone is exploring a demo
 * account. Reads the session: keep it in <Suspense>.
 *
 * It streams in after the page, so it goes after the content and sticks to the
 * bottom of the screen (above the phone tab bar, which is 57.5px plus the
 * safe area): a strip at the top would push the whole page down when it
 * arrives, a layout shift every demo visitor would see.
 */
export async function DemoBanner() {
  const user = await getCurrentUser();
  if (!user?.is_demo) return null;

  return (
    <div className="sticky bottom-[calc(57.5px+env(safe-area-inset-bottom))] z-30 mt-auto border-t bg-background md:bottom-0">
      <div
        role="status"
        className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-primary/10 px-4 py-2 text-center text-sm"
      >
        <span className="flex items-center gap-1.5">
          <Eye className="size-4 text-primary" aria-hidden />
          You&apos;re exploring a demo with sample data. It&apos;s deleted after {DEMO_LIFETIME_HOURS} hours.
        </span>
        <form action={leaveDemo}>
          <button type="submit" className="font-medium text-primary underline underline-offset-4 hover:no-underline">
            Sign in to start your own
          </button>
        </form>
      </div>
    </div>
  );
}
