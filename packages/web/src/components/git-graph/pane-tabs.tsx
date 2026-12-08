import { PANES, type Pane } from "@/components/git-graph/git-graph.types";
import { cn } from "@/lib/utils";

export interface PaneTabsProps {
  pane: Pane;
  onPane: (pane: Pane) => void;
}

/** Narrow windows (below `lg`) show one pane at a time: these tabs pick it. */
export function PaneTabs({ pane, onPane }: PaneTabsProps) {
  return (
    <div role="tablist" aria-label="Pane" className="flex shrink-0 rounded-full border border-rule bg-paper-2 p-0.5 lg:hidden">
      {PANES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={pane === value}
          onClick={() => onPane(value)}
          className={cn(
            "h-7 flex-1 cursor-pointer rounded-full text-xs font-medium whitespace-nowrap transition-colors",
            pane === value ? "bg-surface text-ink shadow-[0_1px_2px_oklch(0%_0_0/0.08)]" : "text-muted-foreground hover:text-ink",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
