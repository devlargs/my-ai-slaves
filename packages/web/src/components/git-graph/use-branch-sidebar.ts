import type { LocalBranch, PullRequestSummary, RemoteBranch, RepoGraph, RepoPullRequests, StashEntry } from "@my-ai-slaves/shared";
import { useMemo, useState } from "react";
import type { RemoteGroup } from "@/components/git-graph/sidebar.types";
import {
  filterLocal,
  filterPulls,
  filterQuery,
  filterRemote,
  filterStashes,
  groupRemotes,
  hiddenStashCount,
} from "@/components/git-graph/sidebar.utils";
import { useToggleSet } from "@/components/git-graph/use-toggle-set";
import { buildTree, type TreeNode } from "@/components/git-graph/tree";
import type { GraphView } from "@/components/git-graph/view-state";

export interface BranchSidebarState {
  filter: string;
  setFilter: (filter: string) => void;
  /** The filter, lower-cased and trimmed. */
  q: string;
  closed: Set<string>;
  toggle: (key: string) => void;
  local: LocalBranch[];
  remote: RemoteBranch[];
  localTree: TreeNode<LocalBranch>[];
  remotes: RemoteGroup[];
  hiddenStashes: number;
  stashes: StashEntry[];
  pullList: PullRequestSummary[];
}

/** The branch sidebar's filter, its closed folders and sections, and the filtered lists. */
export function useBranchSidebar(graph: RepoGraph, view: GraphView, pulls: RepoPullRequests | null): BranchSidebarState {
  const [filter, setFilter] = useState("");
  const { closed, toggle } = useToggleSet<string>();
  const q = filterQuery(filter);
  const local = useMemo(() => filterLocal(graph.local, q), [graph.local, q]);
  const remote = useMemo(() => filterRemote(graph.remote, q), [graph.remote, q]);
  const localTree = useMemo(() => buildTree(local, (b) => b.name), [local]);
  const remotes = useMemo(() => groupRemotes(remote), [remote]);
  const hiddenStashes = useMemo(() => hiddenStashCount(graph.stashes, view.hiddenStashes), [graph.stashes, view.hiddenStashes]);
  const stashes = useMemo(() => filterStashes(graph.stashes, view.hiddenStashes, q), [graph.stashes, view.hiddenStashes, q]);
  const pullList = useMemo(() => filterPulls(pulls?.pulls ?? [], q), [pulls, q]);
  return { filter, setFilter, q, closed, toggle, local, remote, localTree, remotes, hiddenStashes, stashes, pullList };
}
