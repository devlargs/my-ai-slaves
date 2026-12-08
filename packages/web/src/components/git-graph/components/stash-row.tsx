import type { StashEntry } from "@my-ai-slaves/shared";
import { InboxIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { stashTitle } from "@/components/git-graph/git-graph.utils";
import { stashLabel } from "@/components/git-graph/view-state";
import { cn } from "@/lib/utils";

export interface StashRowProps {
  stash: StashEntry;
  selected: boolean;
  onPick: (stash: StashEntry) => void;
  onMenu: (e: MouseEvent, stash: StashEntry) => void;
}

export function StashRow({ stash: st, selected, onPick, onMenu }: StashRowProps) {
  return (
    <button
      type="button"
      onClick={() => onPick(st)}
      onContextMenu={(e) => onMenu(e, st)}
      title={stashTitle(st)}
      className={cn(
        "flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs text-ink-2 hover:bg-paper-2 hover:text-ink",
        selected && "bg-signal-soft text-signal-ink hover:bg-signal-soft",
      )}
      style={{ paddingLeft: 8 + 14 }}
    >
      <InboxIcon className="size-3.5 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate">{stashLabel(st)}</span>
    </button>
  );
}
