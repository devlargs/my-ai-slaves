import { ClockIcon, XIcon } from "lucide-react";
import type { QueueFilterStatus } from "@/lib/queue-order";
import { cn } from "@/lib/utils";
import { statusChips } from "../queue-page.utils";

type StatusFilterProps = {
  value: QueueFilterStatus | null;
  onChange: (value: QueueFilterStatus | null) => void;
  total: number;
  counts: Record<QueueFilterStatus, number>;
  /** Sorted by the last thing you sent, newest first. */
  latest: boolean;
  onToggleLatest: () => void;
  /** Something other than All in queue order is picked: offer Clear. */
  canClear: boolean;
  onClear: () => void;
};

const chipClass = (active: boolean) =>
  cn(
    "inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
    active ? "border-signal/55 bg-signal-soft text-signal-ink" : "border-rule text-ink-2 hover:border-rule-strong hover:text-ink",
  );

/** The queue's chips: All, Pinned, then each status, with their counts; then the Latest sort and Clear. */
export function StatusFilter({ value, onChange, total, counts, latest, onToggleLatest, canClear, onClear }: StatusFilterProps) {
  return (
    <div role="group" aria-label="Filter and sort the queue" className="mt-2 flex flex-wrap gap-1">
      {statusChips(total, counts).map((c) => {
        const active = value === c.key;
        return (
          <button
            type="button"
            key={c.key ?? "all"}
            aria-pressed={active}
            // A second click on the picked status goes back to All.
            onClick={() => onChange(active && c.key !== null ? null : c.key)}
            className={cn(chipClass(active), !active && c.count === 0 && c.key !== null && "text-muted-foreground")}
          >
            {c.label}
            <span className="num text-muted-foreground">{c.count}</span>
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={latest}
        title="Newest first, by when you last queued or replied (shows every status)"
        onClick={onToggleLatest}
        className={chipClass(latest)}
      >
        <ClockIcon className="size-3" aria-hidden />
        Latest
      </button>
      {canClear && (
        <button
          type="button"
          onClick={onClear}
          className="inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)"
        >
          <XIcon className="size-3" aria-hidden />
          Clear
        </button>
      )}
    </div>
  );
}
