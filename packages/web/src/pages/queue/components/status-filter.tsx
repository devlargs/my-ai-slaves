import type { QueueFilterStatus } from "@/lib/queue-order";
import { cn } from "@/lib/utils";
import { statusChips } from "../queue-page.utils";

type StatusFilterProps = {
  value: QueueFilterStatus | null;
  onChange: (value: QueueFilterStatus | null) => void;
  total: number;
  counts: Record<QueueFilterStatus, number>;
};

/** The queue's chips: All, Pinned, then each status, with their counts. */
export function StatusFilter({ value, onChange, total, counts }: StatusFilterProps) {
  return (
    <div role="group" aria-label="Filter by status" className="mt-2 flex flex-wrap gap-1">
      {statusChips(total, counts).map((c) => {
        const active = value === c.key;
        return (
          <button
            type="button"
            key={c.key ?? "all"}
            aria-pressed={active}
            // A second click on the picked status goes back to All.
            onClick={() => onChange(active ? null : c.key)}
            className={cn(
              "inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
              active
                ? "border-signal/55 bg-signal-soft text-signal-ink"
                : "border-rule text-ink-2 hover:border-rule-strong hover:text-ink",
              !active && c.count === 0 && c.key !== null && "text-muted-foreground",
            )}
          >
            {c.label}
            <span className="num text-muted-foreground">{c.count}</span>
          </button>
        );
      })}
    </div>
  );
}
