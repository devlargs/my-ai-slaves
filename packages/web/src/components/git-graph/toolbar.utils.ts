import type { GitHistory, LocalBranch, PullMode, StashEntry } from "@my-ai-slaves/shared";
import { PULL_LABELS } from "@/components/git-graph/toolbar.types";

/** A remembered pull mode, else the default (fast-forward if possible). */
export function parsePullMode(v: string | null): PullMode {
  return v && v in PULL_LABELS ? (v as PullMode) : "pull-ff";
}

/** Undo's tooltip. */
export function undoTitle(history: GitHistory | null): string {
  return history?.undo ? `Undo ${history.undo}` : "Nothing to undo";
}

/** Redo's tooltip. */
export function redoTitle(history: GitHistory | null): string {
  return history?.redo ? `Redo ${history.redo}` : "Nothing to redo";
}

/** Push's tooltip: where the checked-out branch goes. */
export function pushTitle(current: LocalBranch | null): string {
  return !current
    ? "No branch is checked out, nothing to push"
    : current.upstream
      ? `Push ${current.name} to ${current.upstream}`
      : `Push ${current.name} and set its upstream`;
}

/** Stash's tooltip. */
export function stashTitleFor(hasChanges: boolean): string {
  return hasChanges ? "Stash every uncommitted change (untracked files too)" : "No changes to stash";
}

/** Pop's tooltip. */
export function popTitle(topStash: StashEntry | undefined): string {
  return topStash ? `Pop ${topStash.message}` : "No stashes to pop";
}
