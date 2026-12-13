import { Suspense } from "react";
import { MobileHeader, MobileNav } from "@/components/app-shell/mobile-nav";
import { SearchProvider } from "@/components/app-shell/search";
import { Sidebar } from "@/components/app-shell/sidebar";
import { DemoBanner } from "@/components/demo-banner";
import {
  OfflineNotice,
  ServiceWorkerSetup,
} from "@/components/offline/service-worker";

// The signed-in app's shell. The (app) folder is a route group: it shares this
// layout without adding to the URL, so /today stays /today.
//
// No auth check here: layouts don't re-render on navigation, so each page
// calls requireOnboardedUser() itself.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SearchProvider>
      <div className="flex flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileHeader />
          <ServiceWorkerSetup />
          <OfflineNotice />
          {/* Bottom padding keeps content clear of the phone tab bar. */}
          <div className="flex flex-1 flex-col pb-20 md:pb-0">
            {children}
            {/* After the content, so it can't push the page down when it streams in. */}
            <Suspense fallback={null}>
              <DemoBanner />
            </Suspense>
          </div>
        </div>
        <MobileNav />
      </div>
    </SearchProvider>
  );
}
