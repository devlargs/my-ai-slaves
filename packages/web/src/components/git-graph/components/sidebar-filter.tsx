import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { GraphView } from "@/components/git-graph/view-state";

export interface SidebarFilterProps {
  count: number;
  view: GraphView;
  filter: string;
  onFilter: (filter: string) => void;
  onShowAll: () => void;
}

/** The sidebar's top: how many branches it lists, Show all / Unsolo all, and the filter box. */
export function SidebarFilter({ count, view, filter, onFilter, onShowAll }: SidebarFilterProps) {
  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-b border-rule p-2">
      <span className="flex items-center text-xs text-ink-2">
        Viewing <span className="num ml-1 font-medium text-signal-ink">{count}</span>
        {(view.hidden.length > 0 || view.solo.length > 0) && (
          <button type="button" onClick={onShowAll} className="ml-auto cursor-pointer text-signal-ink hover:underline">
            {view.solo.length > 0 ? "Unsolo all" : "Show all"}
          </button>
        )}
      </span>
      <div className="relative">
        <Input
          value={filter}
          onChange={(e) => onFilter(e.target.value)}
          placeholder="Filter branches, PRs and stashes"
          className="h-7 pr-7 text-xs"
        />
        <SearchIcon className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      </div>
    </div>
  );
}
