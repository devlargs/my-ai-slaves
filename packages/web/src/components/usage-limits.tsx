import type { UsageLimits, UsageWindow } from "@my-ai-slaves/shared";
import { usageWindowView } from "@/lib/usage-limits";
import { cn } from "@/lib/utils";

const FILL = { normal: "bg-signal", warning: "bg-warning", danger: "bg-danger" } as const;

function UsageRow({ label, window, now }: { label: string; window: UsageWindow; now: Date }) {
  const view = usageWindowView(window, now);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div className="min-w-0 basis-36">
        <div className="text-xs font-medium">{label}</div>
        <div className="truncate text-[11px] text-muted-foreground">{view.resets}</div>
      </div>
      <div
        className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-paper-2"
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={view.percent}
      >
        <div className={cn("h-full rounded-full", FILL[view.tone])} style={{ width: `${view.percent}%` }} />
      </div>
      <div className="w-16 shrink-0 text-right text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
        {view.percent}% used
      </div>
    </div>
  );
}

/** A Claude subscription's current session (5-hour) and weekly usage, as its last run reported them. */
export function UsageLimitBars({ limits }: { limits: UsageLimits }) {
  const now = new Date();
  return (
    <div
      className="flex flex-col gap-2 border-t border-rule pt-2"
      title={`As of the last run (${new Date(limits.updatedAt).toLocaleString()})`}
    >
      {limits.session && <UsageRow label="Current session" window={limits.session} now={now} />}
      {limits.weekly && <UsageRow label="This week" window={limits.weekly} now={now} />}
    </div>
  );
}
