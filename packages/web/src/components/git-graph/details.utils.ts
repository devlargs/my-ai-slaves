import type { CommitFile, MergeState, WorkingChanges } from "@my-ai-slaves/shared";
import type { WipSection } from "@/components/git-graph/details.types";

/** The WIP's distinct changed files, staged files and conflicts. */
export function wipCounts(changes: WorkingChanges | null): { total: number; staged: number; conflicts: number } {
  return {
    total: changes ? new Set([...changes.staged, ...changes.unstaged, ...changes.conflicted].map((f) => f.path)).size : 0,
    staged: changes?.staged.length ?? 0,
    conflicts: changes?.conflicted.length ?? 0,
  };
}

/** What identifies a merge in progress (its prefilled message changes with it); null when none. */
export function mergeKey(merge: MergeState | null): string | null {
  return merge ? `${merge.ref}\n${merge.summary}` : null;
}

/** Whether Commit can run: a summary, no conflicts, and something to commit (staged files, an amend or a merge). */
export function canCommitWip(input: {
  busy: boolean;
  summary: string;
  conflicts: number;
  staged: number;
  amend: boolean;
  merging: boolean;
}): boolean {
  const { busy, summary, conflicts, staged, amend, merging } = input;
  return !busy && !!summary.trim() && conflicts === 0 && (staged > 0 || amend || merging);
}

/** The summary is one line: pasted line breaks become spaces. */
export function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ");
}

/** A WIP list's button that acts on all of its files. */
export function sectionAllLabel(key: WipSection): string {
  return key === "conflicted" ? "Mark All Resolved" : key === "unstaged" ? "Stage All Changes" : "Unstage All Changes";
}

/** The Commit button's label when no merge is in progress. */
export function commitButtonLabel(conflicts: number, staged: number, amend: boolean): string {
  return conflicts > 0
    ? "Resolve Conflicts to Commit"
    : staged === 0 && !amend
      ? "Stage Changes to Commit"
      : amend
        ? "Amend Previous Commit"
        : `Commit Changes to ${staged} ${staged === 1 ? "File" : "Files"}`;
}

/** What shows in place of a file's diff when there's none to draw. */
export function emptyDiffMessage(unreadable: boolean, truncated: boolean | undefined): string {
  return unreadable
    ? "This diff couldn't be read."
    : truncated
      ? "Too large to show: the diff is over the size limit."
      : "No text changes in this file (mode change or empty file).";
}

/** The open file's place in the list, and its neighbours. */
export function filePosition(
  files: CommitFile[],
  path: string,
): { index: number; prev: CommitFile | undefined; next: CommitFile | undefined } {
  const index = files.findIndex((f) => f.path === path);
  return { index, prev: files[index - 1], next: files[index + 1] };
}
