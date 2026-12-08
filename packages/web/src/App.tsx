import { useDeferredValue, useEffect } from "react";
import { ActiveMachineLock } from "@/components/active-machine-lock";
import { PageError } from "@/components/app-shell/page-error";
import { SessionExpired } from "@/components/app-shell/session-expired";
import { Sidebar } from "@/components/app-shell/sidebar";
import { useRoute } from "@/components/app-shell/use-route";
import { PathMissingAlert } from "@/components/cloud-sync";
import { ErrorBoundary } from "@/components/error-boundary";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useStore, ws } from "@/lib/store";
import { AccountPage } from "@/pages/account-page";
import { HistoryPage } from "@/pages/history/history-page";
import { PromptsPage } from "@/pages/prompts/prompts-page";
import { QueuePage } from "@/pages/queue-page";
import { ReposPage } from "@/pages/repos/repos-page";
import { ScriptsPage } from "@/pages/scripts/scripts-page";
import { SettingsPage } from "@/pages/settings/settings-page";
import { StatsPage } from "@/pages/stats/stats-page";

export function App() {
  const route = useRoute();
  // The sidebar shows the new route at once; the page itself switches in a background render that
  // yields to typing and clicks, so a heavy page (a long live output) never freezes the window.
  const page = useDeferredValue(route);
  const unauthorized = useStore((s) => s.unauthorized);

  useEffect(() => {
    // Confirms the session cookie first (a 401 flips to the "session expired" screen), then opens the socket.
    api
      .session()
      .then(() => ws.start())
      .catch(() => {});
  }, []);

  if (unauthorized) return <SessionExpired />;

  return (
    <TooltipProvider delayDuration={250}>
    <div className="flex h-full flex-col lg:flex-row">
      <Sidebar route={route} />
      <main className="scroll-quiet min-h-0 min-w-0 flex-1 overflow-auto">
        {/* Another machine is the active one: covers every page (they stay mounted underneath). */}
        <ActiveMachineLock />
        <PathMissingAlert />
        {/* A render error in one page shows here; the sidebar and the other pages keep working. */}
        <ErrorBoundary resetKey={page} fallback={(error, reset) => <PageError error={error} onRetry={reset} />}>
          {page === "queue" && <QueuePage />}
          {page === "repos" && <ReposPage />}
          {page === "prompts" && <PromptsPage />}
          {page === "settings" && <SettingsPage />}
          {page === "account" && <AccountPage />}
          {page === "history" && <HistoryPage />}
          {page === "stats" && <StatsPage />}
          {page === "scripts" && <ScriptsPage />}
        </ErrorBoundary>
      </main>
    </div>
    </TooltipProvider>
  );
}
