import type { LocalBranch, PullMode, Settings, StashEntry } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import type { GitGraphDialogProps, NamingState } from "@/components/git-graph/git-graph.types";
import { currentLocalBranch, hideStash, rowOf } from "@/components/git-graph/git-graph.utils";
import { PAGE } from "@/components/git-graph/layout";
import { type GraphToast, useGraphToasts } from "@/components/git-graph/toasts";
import { type GitAction, PULL_KEY, storedPullMode } from "@/components/git-graph/toolbar";
import { type GraphActions, useGraphActions } from "@/components/git-graph/use-graph-actions";
import { type GraphData, useGraphData } from "@/components/git-graph/use-graph-data";
import { type GraphMenus, useGraphMenus } from "@/components/git-graph/use-graph-menus";
import { type GraphRows, useGraphRows } from "@/components/git-graph/use-graph-rows";
import { type GraphSelection, useGraphSelection } from "@/components/git-graph/use-graph-selection";
import { useWipActions, type WipActions } from "@/components/git-graph/use-wip-actions";
import { type ComposeCommitsState, useComposeCommits } from "@/components/git-graph/use-compose-commits";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { storageSet } from "@/lib/utils";

export interface GitGraphModel extends GraphData, GraphSelection, GraphRows, GraphMenus, GraphActions, WipActions, ComposeCommitsState {
  repoId: string;
  repoName: string;
  /** Show commit authors' avatars (a setting). */
  avatars: boolean;
  /** The top-right alerts: one per action that ran, green when it worked, red (with git's message) when it didn't. */
  toasts: GraphToast[];
  dismissToast: (id: number) => void;
  acting: GitAction | null;
  currentBranch: LocalBranch | null;
  pullMode: PullMode;
  changePullMode: (mode: PullMode) => void;
  /** The inline branch-name field: at the checked-out commit (Branch button) or a right-clicked one. */
  naming: NamingState | null;
  setNaming: Dispatch<SetStateAction<NamingState | null>>;
  namingRow: number;
  startNaming: (at: string | null) => void;
  /** Select a commit (or a stash) and scroll the graph to it. */
  jump: (hash: string) => void;
  /** Jump to a commit and show the graph pane. */
  pick: (hash: string) => void;
  pickStash: (stash: StashEntry) => void;
  /** A click on a graph row: select it (or unselect it). */
  toggleRow: (hash: string, isStash: boolean) => void;
  hideStashRow: (stash: StashEntry) => void;
  refresh: () => void;
  onEscape: (e: KeyboardEvent) => void;
}

/** Everything the commit graph dialog shows and does, for the repo it's open on. */
export function useGitGraph({ repoId, repoName, open }: GitGraphDialogProps): GitGraphModel {
  const { data: settings } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const avatars = settings?.commitAvatars ?? false;
  const data = useGraphData(repoId, open);
  const { graph, setGraph, view, setView, limit, setLimit, load, loadPulls } = data;
  const selection = useGraphSelection(repoId, graph);
  const { selected, setSelected, setPane, setOpenFile, setWipFile, setCompare, setCompareFile, details } = selection;
  const rows = useGraphRows(graph, view, selection);
  const { index, headRow, stashByHash, scrollToRow, setScrollTop } = rows;
  const { toasts, notify, dismiss: dismissToast, clear: clearToasts } = useGraphToasts();
  const [acting, setActing] = useState<GitAction | null>(null);
  const [pullMode, setPullMode] = useState<PullMode>(storedPullMode);
  const [naming, setNaming] = useState<NamingState | null>(null);
  const menus = useGraphMenus(acting);
  const { setMenu, setStashMenu, setPullMenu } = menus;
  const currentBranch = currentLocalBranch(graph);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the dialog closes (the setters and the cache never change)
  useEffect(() => {
    if (!open) {
      setGraph(null);
      setSelected(null);
      setLimit(PAGE);
      setScrollTop(0);
      setNaming(null);
      setMenu(null);
      setStashMenu(null);
      setPullMenu(null);
      setCompare(null);
      setCompareFile(null);
      clearToasts();
      details.current.clear();
    }
  }, [open, clearToasts]);

  const startNaming = (at: string | null) => {
    setOpenFile(null);
    setWipFile(null);
    setCompareFile(null);
    setNaming({ at });
    scrollToRow(rowOf(at, index, headRow));
  };

  const actions = useGraphActions({
    repoId,
    data,
    selection,
    notify,
    acting,
    setActing,
    setNaming,
    startNaming,
    pullMode,
    currentBranch,
    rebaseOnto: menus.rebaseOnto,
    setRebaseOnto: menus.setRebaseOnto,
  });

  const wipActions = useWipActions({ repoId, data, selection, notify });
  const compose = useComposeCommits({ repoId, open, data, selection });

  const jump = (hash: string) => {
    const i = index.get(hash);
    // A stash whose commit isn't drawn (not loaded, or hidden) has no row: still show its details, with nothing to scroll to.
    if (i === undefined && !stashByHash.has(hash)) return;
    setSelected(hash);
    setOpenFile(null);
    setWipFile(null);
    setCompare(null);
    setCompareFile(null);
    if (i === undefined) return;
    scrollToRow(i);
  };

  return {
    ...data,
    ...selection,
    ...rows,
    ...menus,
    ...actions,
    ...wipActions,
    ...compose,
    repoId,
    repoName,
    avatars,
    toasts,
    dismissToast,
    acting,
    currentBranch,
    pullMode,
    changePullMode: (mode) => {
      setPullMode(mode);
      storageSet(PULL_KEY, mode);
    },
    naming,
    setNaming,
    namingRow: naming ? rowOf(naming.at, index, headRow) : headRow,
    startNaming,
    jump,
    pick: (hash) => {
      jump(hash);
      setPane("graph");
    },
    pickStash: (stash) => {
      jump(stash.hash);
      // Picked again after going back to the graph: the details effect won't rerun, so open the preview here.
      const again = selected === stash.hash ? details.current.get(stash.hash)?.files[0] : undefined;
      if (again) setOpenFile(again.path);
      // Its diff opens in the graph's place (or, with no files, its details show there).
      setPane("graph");
    },
    toggleRow: (hash, isStash) => {
      const isSelected = hash === selected;
      setCompare(null);
      setSelected(isSelected ? null : hash);
      // A stash opens its diff where the graph was; a commit shows its details.
      if (!isSelected) setPane(isStash ? "graph" : "details");
    },
    hideStashRow: (stash) => {
      setView(hideStash(view, graph?.stashes, stash.hash));
      if (selected === stash.hash) setSelected(null);
    },
    refresh: () => {
      details.current.clear();
      void load(limit);
      void loadPulls();
    },
    onEscape: (e) => {
      // Escape in the branch name field cancels it, not the whole view.
      if (naming) {
        e.preventDefault();
        setNaming(null);
      }
      if (actions.localExists) {
        e.preventDefault();
        actions.setLocalExists(null);
      }
    },
  };
}
