import { queueCountsTitle } from "@/components/app-shell/app-shell.utils";
import { LiveDot } from "@/components/status";
import { cn } from "@/lib/utils";

interface QueueCountsProps {
  total: number;
  running: number;
  review: number;
  answered: number;
  className?: string;
}

/**
 * How many tasks are running (coral, live dot) and how many are in the queue: the same number as the Queue
 * pane's header, light green while any of them wait for review. Nothing when the queue is empty.
 */
export function QueueCounts({ total, running, review, answered, className }: QueueCountsProps) {
  if (total === 0) return null;
  const title = queueCountsTitle(total, review, answered);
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
