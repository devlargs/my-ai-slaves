import type { CommitFile, GraphCommit, LocalBranch, RepoGraph, StashEntry, WorkingChanges } from "@my-ai-slaves/shared";
import type { WipSection } from "@/components/git-graph/details";
import {
  type GraphLayout,
  type GraphRow,
  type LocalExistsState,
  PANE,
  type Pane,
  WIP_SECTIONS,
  type WipFileRef,
} from "@/components/git-graph/git-graph.types";
import { layout, OVERSCAN, ROW, wipCommit } from "@/components/git-graph/layout";
import { withStashes } from "@/components/git-graph/stashes";
import {
  type GraphView,
  type MenuTarget,
  type RefGroup,
  refCommits,
  visibleCommits,
} from "@/components/git-graph/view-state";
import { cn } from "@/lib/utils";

/** Space under the last row for the "Load older commits" button. */
const MORE_SPACE = 44;

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** A ref that marks the checked-out commit. */
export function isHeadRef(ref: string): boolean {
  return ref === "HEAD" || ref.startsWith("HEAD -> ");
}

/** The checked-out commit among these, if it's one of them. */
export function headCommit(commits: GraphCommit[]): GraphCommit | undefined {
  return commits.find((c) => c.refs.some(isHeadRef));
}

/** The checked-out local branch, or null (detached, or no graph). */
export function currentLocalBranch(graph: RepoGraph | null): LocalBranch | null {
  return graph?.local.find((b) => b.current) ?? null;
}

/** The rows to draw: the visible commits, their stashes, and the WIP row on top when there are changes. */
export function graphLayout(graph: RepoGraph | null, view: GraphView): GraphLayout {
  if (!graph) return layout([]);
  // Stashes are drawn where they were made, a dotted line down to their commit.
  const commits = withStashes(visibleCommits(graph, view), graph.stashes, view.hiddenStashes);
  const pinned = view.pinned ? (refCommits(graph).get(view.pinned) ?? null) : null;
  const dotted = new Set(graph.stashes.map((st) => st.hash));
  if (!graph.wip) return layout(commits, pinned, dotted);
  // The WIP row hangs off the checked-out commit (when that's shown).
  const head = headCommit(graph.commits)?.hash ?? currentLocalBranch(graph)?.commit ?? null;
  if (head && !commits.some((c) => c.hash === head)) return layout(commits, pinned, dotted);
  return layout([wipCommit(head), ...commits], pinned, dotted);
}

/** The checked-out commit's row (where a new branch starts), or the first row. */
export function headRowIndex(rows: GraphRow[]): number {
  return Math.max(0, rows.findIndex((r) => r.commit.refs.some(isHeadRef)));
}

/** The row a commit is on, falling back to the checked-out one (no commit, or not drawn). */
export function rowOf(at: string | null, index: ReadonlyMap<string, number>, headRow: number): number {
  return at ? (index.get(at) ?? headRow) : headRow;
}

/** The rows to render for this scroll position, with some overscan above and below. */
export function visibleRange(scrollTop: number, viewport: number, count: number): { first: number; last: number } {
  return {
    first: Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN),
    last: Math.min(count, Math.ceil((scrollTop + viewport) / ROW) + OVERSCAN),
  };
}

/** Where to scroll so a row out of view sits mid-way; null when it's already in view. */
export function scrollTopToShow(row: number, scrollTop: number, clientHeight: number): number | null {
  if (row * ROW < scrollTop || (row + 1) * ROW > scrollTop + clientHeight) return Math.max(0, row * ROW - clientHeight / 2);
  return null;
}

/** The scrolled list's height: every row, plus room for "Load older commits". */
export function listHeight(rowCount: number, more: boolean): number {
  return rowCount * ROW + (more ? MORE_SPACE : 0);
}

/** An open WIP diff follows its file when it's staged / unstaged, and closes when the file is gone. */
export function followWipFile(f: WipFileRef | null, w: WorkingChanges): WipFileRef | null {
  if (!f || w[f.section].some((x) => x.path === f.path)) return f;
  const other = WIP_SECTIONS.find((s) => w[s].some((x) => x.path === f.path));
  return other ? { section: other, path: f.path } : null;
}

/** The paths to stage / unstage (null = all). Unstaging a rename takes both sides of it out of the index. */
export function indexPaths(stage: boolean, files: CommitFile[] | null): string[] | null {
  return files && [...new Set(files.flatMap((f) => (stage || !f.oldPath ? [f.path] : [f.path, f.oldPath])))];
}

export function wipPatch(wip: WorkingChanges, section: WipSection): string {
  return section === "staged" ? wip.stagedPatch : section === "unstaged" ? wip.unstagedPatch : wip.conflictedPatch;
}

/** The open WIP file's button: what it does depends on the list it's in. */
export function wipFileActionLabel(section: WipSection): string {
  return section === "staged" ? "Unstage File" : section === "unstaged" ? "Stage File" : "Mark Resolved";
}

/**
 * A remote branch whose same-named local branch is at another commit and not just behind it (that one is
 * fast-forwarded): checking it out asks first. Null when it can be checked out straight away.
 */
export function localBranchInTheWay(graph: RepoGraph, ref: string): LocalExistsState | null {
  const remote = graph.remote.find((r) => r.ref === ref);
  const local = remote && graph.local.find((b) => b.name === remote.name);
  if (remote && local && local.commit !== remote.commit && !(local.upstream === ref && local.ahead === 0)) {
    return { ref, name: local.name };
  }
  return null;
}

/** The ref a double-clicked branch label checks out: the local branch, else its first remote. */
export function groupCheckoutRef(g: RefGroup): string | null {
  return g.local ? g.name : g.remotes[0] ? `${g.remotes[0]}/${g.name}` : null;
}

/** What a right-clicked branch label's menu acts on. */
export function groupMenuTarget(commit: string, g: RefGroup): MenuTarget {
  return { commit, local: g.local ? g.name : null, remotes: g.remotes.map((r) => `${r}/${g.name}`) };
}

/** The view with this stash hidden, dropping hashes of stashes that are gone (popped, dropped, re-messaged). */
export function hideStash(view: GraphView, stashes: StashEntry[] | undefined, hash: string): GraphView {
  const live = new Set(stashes?.map((x) => x.hash));
  return { ...view, hiddenStashes: [...view.hiddenStashes.filter((h) => live.has(h)), hash] };
}

/** The checked-out branch's name, or a detached commit's short hash. */
export function shortHead(head: string): string {
  return head.length === 40 ? head.slice(0, 10) : head;
}

/** The line under the title. */
export function graphSummary(graph: RepoGraph | null): string {
  return graph ? `${graph.commits.length}${graph.more ? "+" : ""} commits · all branches` : "Commit graph";
}

/** A stash row's tooltip. */
export function stashTitle(stash: StashEntry): string {
  return `stash@{${stash.index}}: ${stash.message}`;
}

/** A pane's wrapper class: a narrow window shows only the picked pane. */
export function paneClass(pane: Pane, p: Pane): string {
  return cn(PANE, pane !== p && "max-lg:hidden");
}
