import { NAV, type Route } from "@/components/app-shell/app-shell.types";
import { queueTally } from "@/components/app-shell/app-shell.utils";
import { Mark } from "@/components/app-shell/mark";
import { MobileTopBar } from "@/components/app-shell/mobile-top-bar";
import { NavLink } from "@/components/app-shell/nav-link";
import { NotificationPrompt } from "@/components/app-shell/notification-prompt";
import { useSidebarDrawer } from "@/components/app-shell/use-sidebar-drawer";
import { CloudSyncIndicator } from "@/components/cloud-sync";
import { UpdateControl } from "@/components/desktop-update";
import { ResizeHandle, useResizableWidth } from "@/components/resize-handle";
import { ThemeToggle } from "@/components/theme-toggle";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useRunningScripts } from "@/pages/scripts/use-running-scripts";

interface SidebarProps {
  route: Route;
}

export function Sidebar({ route }: SidebarProps) {
  const connected = useStore((s) => s.connected);
  const tasks = useStore((s) => s.tasks);
  const tally = queueTally(tasks);
  const runningScripts = useRunningScripts(false).scripts?.length ?? 0;

  const navWidth = useResizableWidth({ key: "slaves.sidebarWidth", initial: 224, min: 180, max: 400, reserve: 900 });

  const [open, setOpen] = useSidebarDrawer(route);
  const current = NAV.find((n) => n.route === route);

  return (
    <>
    <MobileTopBar title={current?.label} open={open} onOpen={() => setOpen(true)} connected={connected} tally={tally} />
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
        {NAV.map((item) => (
          <NavLink key={item.route} item={item} active={route === item.route} tally={tally} runningScripts={runningScripts} />
        ))}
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
