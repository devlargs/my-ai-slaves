import type { NavItem, QueueTally } from "@/components/app-shell/app-shell.types";
import { QueueCounts } from "@/components/app-shell/queue-counts";
import { LiveDot } from "@/components/status";
import { cn } from "@/lib/utils";

interface NavLinkProps {
  item: NavItem;
  active: boolean;
  tally: QueueTally;
  runningScripts: number;
}

/** One page in the sidebar, with the queue's counts or the running scripts' count next to it. */
export function NavLink({ item: { route: r, label, icon: Icon }, active, tally, runningScripts }: NavLinkProps) {
  return (
    <a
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
      {r === "queue" && <QueueCounts total={tally.total} running={tally.running} review={tally.review} answered={tally.answered} className="ml-auto" />}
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
}
