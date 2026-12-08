import type { PullRequestSummary } from "@my-ai-slaves/shared";
import { GitPullRequestDraftIcon, GitPullRequestIcon } from "lucide-react";
import type { MouseEvent } from "react";
import type { PullBranchRef } from "@/components/git-graph/sidebar.types";
import { pullRowTitle } from "@/components/git-graph/sidebar.utils";
import { cn } from "@/lib/utils";

export interface PullRowProps {
  pr: PullRequestSummary;
  branch: PullBranchRef | null;
  selected: boolean;
  onPick: () => void;
  onMenu: (e: MouseEvent) => void;
  onCheckout?: () => void;
}

export function PullRow({ pr, branch, selected, onPick, onMenu, onCheckout }: PullRowProps) {
  const Icon = pr.draft ? GitPullRequestDraftIcon : GitPullRequestIcon;
  return (
    <button
      type="button"
      onClick={onPick}
      onContextMenu={onMenu}
      onDoubleClick={onCheckout}
      title={pullRowTitle(pr, branch)}
      className={cn(
        "flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs text-ink-2 hover:bg-paper-2 hover:text-ink",
        selected && "bg-signal-soft text-signal-ink hover:bg-signal-soft",
      )}
      style={{ paddingLeft: 8 + 14 }}
    >
      <Icon className={cn("size-3.5 shrink-0", pr.review === "APPROVED" ? "text-success-ink" : "opacity-70")} />
      <span className="num shrink-0 text-muted-foreground">#{pr.number}</span>
      <span className={cn("min-w-0 flex-1 truncate", pr.draft && "opacity-70")}>{pr.title}</span>
    </button>
  );
}
