import {
  BarChart3Icon,
  BellIcon,
  FolderGit2Icon,
  HistoryIcon,
  LibraryBigIcon,
  ListOrderedIcon,
  type LucideIcon,
  MenuIcon,
  SettingsIcon,
  SquareTerminalIcon,
  UserRoundIcon,
} from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { ActiveMachineLock } from "@/components/active-machine-lock";
import { CloudSyncIndicator, PathMissingAlert } from "@/components/cloud-sync";
import { UpdateControl } from "@/components/desktop-update";
import { ErrorBoundary } from "@/components/error-boundary";
import { ResizeHandle, useResizableWidth } from "@/components/resize-handle";
import { LiveDot } from "@/components/status";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useStore, ws } from "@/lib/store";
import { cn } from "@/lib/utils";
import { AccountPage } from "@/pages/account-page";
import { HistoryPage } from "@/pages/history-page";
import { PromptsPage } from "@/pages/prompts-page";
import { QueuePage } from "@/pages/queue-page";
import { ReposPage } from "@/pages/repos/repos-page";
import { SettingsPage } from "@/pages/settings/settings-page";
import { ScriptsPage, useRunningScripts } from "@/pages/scripts-page";
import { StatsPage } from "@/pages/stats-page";
import { Linkified } from "@/components/linkified";

type Route = "queue" | "repos" | "prompts" | "settings" | "account" | "history" | "stats" | "scripts";

const NAV: { route: Route; label: string; icon: LucideIcon }[] = [
  { route: "queue", label: "Queue", icon: ListOrderedIcon },
  { route: "repos", label: "Repos", icon: FolderGit2Icon },
  { route: "prompts", label: "Prompts", icon: LibraryBigIcon },
  { route: "settings", label: "Settings", icon: SettingsIcon },
  { route: "account", label: "Account", icon: UserRoundIcon },
  { route: "history", label: "History", icon: HistoryIcon },
  { route: "stats", label: "Statistics", icon: BarChart3Icon },
  { route: "scripts", label: "Running Scripts", icon: SquareTerminalIcon },
];

function readRoute(): Route {
  // "#/repos?repo=x" opens a page at one item.
  const r = location.hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  return NAV.some((n) => n.route === r) ? (r as Route) : "queue";
}

function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}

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

function PageError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-lg flex-col items-start gap-3 px-6 py-16">
      <h2 className="text-[15px] font-semibold text-ink">This page couldn't be shown</h2>
      <p className="text-[13px] text-ink-2">
        Something on it failed to draw. You can try again, or open another page from the sidebar.
      </p>
      <pre className="scroll-quiet max-h-40 w-full overflow-auto rounded-md border border-rule bg-paper-2 px-3 py-2 font-mono text-[11.5px] text-ink-2 whitespace-pre-wrap">
        <Linkified text={error.message || String(error)} />
      </pre>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function Sidebar({ route }: { route: Route }) {
  const connected = useStore((s) => s.connected);
  const tasks = useStore((s) => s.tasks);
  const running = tasks.filter((t) => t.status === "running").length;
  const review = tasks.filter((t) => t.status === "needs-review").length;
  const runningScripts = useRunningScripts(false).scripts?.length ?? 0;

  const navWidth = useResizableWidth({ key: "slaves.sidebarWidth", initial: 224, min: 180, max: 400, reserve: 900 });

  // Narrow windows (below `lg`): the sidebar is a drawer behind the menu button of a slim top bar.
  const [open, setOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: picking a page closes the drawer
  useEffect(() => setOpen(false), [route]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // Widened past the breakpoint while open: the sidebar is back in place, so nothing is left to close.
    const wide = window.matchMedia("(min-width: 64rem)");
    const onWide = () => wide.matches && setOpen(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);
  const current = NAV.find((n) => n.route === route);

  return (
    <>
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-rule bg-paper-2 pr-3 pl-1.5 select-none lg:hidden">
      <Button
        size="icon"
        variant="ghost"
        className="size-9"
        aria-label="Open the menu"
        aria-expanded={open}
        aria-controls="main-nav"
        onClick={() => setOpen(true)}
      >
        <MenuIcon />
      </Button>
      <Mark />
      <span className="title-display min-w-0 truncate text-[15px]">{current?.label}</span>
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        <QueueCounts total={tasks.length} running={running} review={review} />
        <CloudSyncIndicator compact />
        {!connected && (
          <span role="status" aria-label="Reconnecting" title="Reconnecting…" className="size-1.5 rounded-full bg-danger" />
        )}
      </span>
    </header>
    {open && (
      <button
        type="button"
        aria-label="Close the menu"
        tabIndex={-1}
        className="fixed inset-0 z-40 cursor-default bg-(--color-scrim) lg:hidden"
        onClick={() => setOpen(false)}
      />
    )}
    <nav
      id="main-nav"
      aria-label="Main"
      className={cn(
        "relative flex shrink-0 flex-col border-r border-rule bg-paper-2 select-none",
        "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:w-64! max-lg:max-w-[85%] max-lg:overflow-y-auto max-lg:shadow-float",
        open ? "max-lg:animate-in max-lg:slide-in-from-left max-lg:duration-150" : "max-lg:hidden",
      )}
      style={{ width: navWidth.width }}
    >
      <ResizeHandle {...navWidth} label="Resize the sidebar" className="max-lg:hidden" />
      <div className="flex flex-col gap-1 px-4 pt-4 pb-5">
        <div className="flex items-center gap-2">
          <Mark />
          <span className="title-display text-[15px]">My AI Slaves</span>
        </div>
        {/* Only a lost server connection is shown; being connected is the normal state. */}
        {!connected && (
          <div className="flex items-center gap-1.5 pl-7 text-[11px] text-muted-foreground" role="status">
            <span className="size-1.5 rounded-full bg-danger" aria-hidden /> Reconnecting…
          </div>
        )}
        <div className="pl-7">
          <CloudSyncIndicator />
        </div>
      </div>

      <div className="flex flex-col gap-0.5 px-2">
        {NAV.map(({ route: r, label, icon: Icon }) => {
          const active = route === r;
          return (
            <a
              key={r}
              href={`#/${r}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-md border px-2.5 text-[13px] whitespace-nowrap transition-colors duration-150 max-lg:h-10",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-focus)",
                active
                  ? "border-rule bg-surface font-medium text-ink"
                  : "border-transparent text-ink-2 hover:bg-paper-3 hover:text-ink",
              )}
            >
              <Icon className={cn("size-4", active ? "text-ink" : "text-muted-foreground")} />
              {label}
              {r === "queue" && <QueueCounts total={tasks.length} running={running} review={review} className="ml-auto" />}
              {r === "scripts" && runningScripts > 0 && (
                <span
                  title={`${runningScripts} running`}
                  className="num ml-auto inline-flex h-4.5 items-center gap-1 rounded-full bg-signal-soft px-1.5 text-[11px] font-medium text-signal-ink"
                >
                  <LiveDot className="pause-when-inactive" /> {runningScripts}
                </span>
              )}
            </a>
          );
        })}
      </div>

      <div className="mt-auto flex flex-col gap-2 p-3">
        <NotificationPrompt />
        <UpdateControl />
        <ThemeToggle />
      </div>
    </nav>
    </>
  );
}

/**
 * How many tasks are running (coral, live dot) and how many are in the queue: the same number as the Queue
 * pane's header, light green while any of them wait for review. Nothing when the queue is empty.
 */
function QueueCounts({
  total,
  running,
  review,
  className,
}: { total: number; running: number; review: number; className?: string }) {
  if (total === 0) return null;
  const title = [`${total} in the queue`, review > 0 && `${review} waiting for review`].filter(Boolean).join(" · ");
  return (
    <span className={cn("flex items-center gap-1", className)}>
      {running > 0 && (
        <span
          title={`${running} running`}
          className="num inline-flex h-4.5 items-center gap-1 rounded-full bg-signal-soft px-1.5 text-[11px] font-medium text-signal-ink"
        >
          <LiveDot /> {running}
        </span>
      )}
      <span
        title={title}
        className={cn(
          "num inline-flex h-4.5 items-center rounded-full px-1.5 text-[11px] font-medium",
          review > 0 ? "bg-review-soft text-review-ink" : "bg-paper-3 text-muted-foreground",
        )}
      >
        {total}
      </span>
    </span>
  );
}

/** Wordmark glyph: three stacked queue bars, the top one coral (the task being worked on). */
function Mark() {
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden>
      <rect x="2" y="3" width="16" height="4" rx="2" fill="var(--color-signal)" />
      <rect x="2" y="8.5" width="12" height="4" rx="2" fill="var(--color-ink)" />
      <rect x="2" y="14" width="8" height="4" rx="2" fill="var(--color-ink)" opacity="0.35" />
    </svg>
  );
}

function NotificationPrompt() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  if (permission !== "default") return null;
  return (
    <Button
      size="sm"
      variant="outline"
      className="w-full"
      onClick={async () => {
        try {
          setPermission(await Notification.requestPermission());
        } catch {
          setPermission("denied");
        }
      }}
    >
      <BellIcon /> Enable notifications
    </Button>
  );
}

function SessionExpired() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-md rounded-lg border border-rule bg-surface p-6 text-center">
        <h1 className="title-display text-base">Can&apos;t reach the server</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Make sure <code className="font-mono">npm run dev</code> is running, then reload this page.
        </p>
      </div>
    </div>
  );
}
