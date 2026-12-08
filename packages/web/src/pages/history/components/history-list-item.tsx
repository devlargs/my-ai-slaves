import type { HistoryItem } from "@my-ai-slaves/shared";
import { GitBranchIcon } from "lucide-react";
import { TaskStatusBadge } from "@/components/status";
import { cn, formatTime } from "@/lib/utils";

interface HistoryListItemProps {
  item: HistoryItem;
  selected: boolean;
  repoName: string;
  onSelect: () => void;
}

/** One ended task in the History list. */
export function HistoryListItem({ item: h, selected, repoName, onSelect }: HistoryListItemProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex cursor-pointer flex-col gap-1 rounded-lg border bg-surface px-3 py-2.5 text-left transition-[border-color,box-shadow] duration-150",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
        selected ? "border-signal/55 ring-3 ring-signal/10" : "border-rule hover:border-rule-strong",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink" title={h.message}>
          {h.title || h.message}
        </span>
        <TaskStatusBadge status={h.outcome} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-muted-foreground">
        <span>{repoName}</span>
        {h.lastAccount && <span>· {h.lastAccount}</span>}
        {h.branch && (
          <span className="flex items-center gap-0.5">
            <GitBranchIcon className="size-3" />
            {h.branch}
          </span>
        )}
        <span className="num ml-auto">{formatTime(h.endedAt)}</span>
      </div>
    </button>
  );
}
