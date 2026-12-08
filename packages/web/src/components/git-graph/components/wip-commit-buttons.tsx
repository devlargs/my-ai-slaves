import { GitCommitHorizontalIcon, GitMergeIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { commitButtonLabel } from "@/components/git-graph/details.utils";

export interface WipCommitButtonsProps {
  merging: boolean;
  busy: boolean;
  canCommit: boolean;
  conflicts: number;
  staged: number;
  amend: boolean;
  onCommit: () => void;
  onAbortMerge: () => void;
}

/** Commit (or, during a merge, Commit and Merge / Abort Merge). */
export function WipCommitButtons({ merging, busy, canCommit, conflicts, staged, amend, onCommit, onAbortMerge }: WipCommitButtonsProps) {
  if (merging) {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="signal"
          disabled={!canCommit}
          onClick={onCommit}
          title={conflicts > 0 ? "Resolve the conflicted files first" : "⌘/Ctrl + Enter"}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : <GitMergeIcon />}
          Commit and Merge
        </Button>
        <Button
          variant="outline"
          className="border-danger/40 text-danger-ink hover:border-danger/60 hover:bg-danger-soft"
          disabled={busy}
          onClick={onAbortMerge}
        >
          Abort Merge
        </Button>
      </div>
    );
  }
  return (
    <Button variant="signal" disabled={!canCommit} onClick={onCommit} title="⌘/Ctrl + Enter">
      {busy ? <Loader2Icon className="animate-spin" /> : <GitCommitHorizontalIcon />}
      {commitButtonLabel(conflicts, staged, amend)}
    </Button>
  );
}
