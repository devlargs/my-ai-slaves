import type { LocalBranch, PullRequestSummary, RemoteBranch, StashEntry } from "@my-ai-slaves/shared";
import { type PullBranchRef, REVIEW_LABEL, type RemoteGroup } from "@/components/git-graph/sidebar.types";
import { buildTree } from "@/components/git-graph/tree";
import type { GraphView } from "@/components/git-graph/view-state";

/** The ref is out of the graph: hidden, or another ref is soloed. */
export function isHiddenRef(view: GraphView, key: string): boolean {
  return view.solo.length > 0 ? !view.solo.includes(key) : view.hidden.includes(key);
}

/** The filter box's text, ready to match (empty matches everything). */
export function filterQuery(filter: string): string {
  return filter.trim().toLowerCase();
}

export function filterLocal(branches: LocalBranch[], q: string): LocalBranch[] {
  return branches.filter((b) => !q || b.name.toLowerCase().includes(q));
}

export function filterRemote(branches: RemoteBranch[], q: string): RemoteBranch[] {
  return branches.filter((b) => !q || b.ref.toLowerCase().includes(q));
}

/** Remote branches grouped by remote, each as a folder tree. */
export function groupRemotes(branches: RemoteBranch[]): RemoteGroup[] {
  const by = new Map<string, RemoteBranch[]>();
  for (const b of branches) by.set(b.remote, [...(by.get(b.remote) ?? []), b]);
  return [...by].map(([name, list]) => ({ name, tree: buildTree(list, (b) => b.name) }));
}

export function hiddenStashCount(stashes: StashEntry[], hidden: readonly string[]): number {
  return stashes.filter((s) => hidden.includes(s.hash)).length;
}

export function filterStashes(stashes: StashEntry[], hidden: readonly string[], q: string): StashEntry[] {
  return stashes.filter((s) => !hidden.includes(s.hash) && (!q || s.message.toLowerCase().includes(q)));
}

export function filterPulls(pulls: PullRequestSummary[], q: string): PullRequestSummary[] {
  return pulls.filter((p) => !q || p.title.toLowerCase().includes(q) || p.head.toLowerCase().includes(q) || `#${p.number}`.includes(q));
}

/** A pull request row's tooltip: number and title, branches, author, draft and review state, and why it opens GitHub. */
export function pullRowTitle(pr: PullRequestSummary, branch: PullBranchRef | null): string {
  const where = pr.fork && pr.headOwner ? `${pr.headOwner}:${pr.head}` : pr.head;
  const review = pr.review ? REVIEW_LABEL[pr.review] : null;
  return [
    `#${pr.number} ${pr.title}`,
    `${where} → ${pr.base}, by ${pr.author}${pr.draft ? " (draft)" : ""}${review ? `, ${review}` : ""}`,
    branch ? null : pr.fork ? "From a fork: click to open it on GitHub" : "Branch not fetched: click to open it on GitHub",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A local branch is ahead of, behind or gone from its upstream. */
export function hasSync(b: LocalBranch): boolean {
  return b.ahead > 0 || b.behind > 0 || !!b.gone;
}

/** "gone", or "2↑ 1↓". */
export function branchSyncLabel(b: LocalBranch): string {
  return b.gone ? "gone" : [b.ahead > 0 && `${b.ahead}↑`, b.behind > 0 && `${b.behind}↓`].filter(Boolean).join(" ");
}

export function branchSyncTitle(b: LocalBranch): string {
  return b.gone ? `${b.upstream} is gone from the remote` : `${b.ahead} ahead, ${b.behind} behind ${b.upstream}`;
}
