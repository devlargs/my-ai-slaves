import type { GitRefAction, LocalBranch, PullMode } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useState } from "react";
import type { CheckoutAlertState, CheckoutChoice, LocalExistsState, NamingState } from "@/components/git-graph/git-graph.types";
import { errorMessage, localBranchInTheWay } from "@/components/git-graph/git-graph.utils";
import { WIP } from "@/components/git-graph/layout";
import type { GitAction } from "@/components/git-graph/toolbar";
import type { GraphData } from "@/components/git-graph/use-graph-data";
import type { GraphSelection } from "@/components/git-graph/use-graph-selection";
import { outcomeLabel, workingLabel } from "@/components/git-graph/action-labels";
import { api } from "@/lib/api";

export interface GraphActionDeps {
  repoId: string;
  data: GraphData;
  selection: GraphSelection;
  notify: (ok: boolean, title: string, message?: string) => void;
  acting: GitAction | null;
  setActing: Dispatch<SetStateAction<GitAction | null>>;
  setNaming: Dispatch<SetStateAction<NamingState | null>>;
  startNaming: (at: string | null) => void;
  pullMode: PullMode;
  currentBranch: LocalBranch | null;
  rebaseOnto: string | null;
  setRebaseOnto: Dispatch<SetStateAction<string | null>>;
}

export interface GraphActions {
  /** A toolbar button (Branch without a name opens the name field). */
  act: (action: GitAction, name?: string) => Promise<void>;
  runRef: (action: GitRefAction, fromDialog?: boolean, quiet?: boolean) => Promise<void>;
  checkout: (ref: string, choice?: CheckoutChoice) => Promise<void>;
  compareWith: (commit: string) => Promise<void>;
  /** An interactive rebase finished (or failed): say so, and read the graph again when it worked. */
  rebaseDone: (ok: boolean, message?: string) => void;
  localExists: LocalExistsState | null;
  setLocalExists: Dispatch<SetStateAction<LocalExistsState | null>>;
  checkoutAlert: CheckoutAlertState | null;
  setCheckoutAlert: Dispatch<SetStateAction<CheckoutAlertState | null>>;
}

/** Everything here that changes the repo, on a click: each shows the working overlay and reads the graph again. */
export function useGraphActions(deps: GraphActionDeps): GraphActions {
  const { repoId, data, selection, notify, acting, setActing, setNaming, startNaming, pullMode, currentBranch } = deps;
  const { rebaseOnto, setRebaseOnto } = deps;
  const { graph, load, limit, setError, setWorking } = data;
  const { setSelected, setOpenFile, setWipFile, setCompare, setCompareFile, details } = selection;
  /** A double-clicked remote branch whose same-named local branch is elsewhere: GitKraken's "A local 'x' already exists" bar. */
  const [localExists, setLocalExists] = useState<LocalExistsState | null>(null);
  const [checkoutAlert, setCheckoutAlert] = useState<CheckoutAlertState | null>(null);
  const failed = (action: Parameters<typeof outcomeLabel>[0], e: unknown) => notify(false, outcomeLabel(action, false), errorMessage(e));

  const act = async (action: GitAction, name?: string) => {
    if (action === "branch" && name === undefined) {
      startNaming(null);
      return;
    }
    setActing(action);
    setWorking(workingLabel(action));
    setError(null);
    try {
      if (action === "undo") await api.gitUndo(repoId);
      else if (action === "redo") await api.gitRedo(repoId);
      else if (action === "pull") await api.gitPull(repoId, pullMode);
      else if (action === "push") {
        if (currentBranch) await api.gitRefAction(repoId, { op: "push", branch: currentBranch.name });
      } else if (action === "stash") await api.gitRefAction(repoId, { op: "stash-save" });
      else if (action === "pop") {
        const top = graph?.stashes[0];
        if (top) await api.gitRefAction(repoId, { op: "stash-apply", index: top.index, stash: top.hash, pop: true });
      } else await api.gitBranch(repoId, name!);
      setNaming(null);
      notify(true, outcomeLabel(action === "push" && currentBranch ? { op: "push", branch: currentBranch.name } : action, true));
    } catch (e) {
      failed(action, e);
    } finally {
      setActing(null);
      await load(limit);
      setWorking(null);
    }
  };

  /**
   * A right-click menu action. Its outcome shows as an alert in the top-right corner; a dialog that asked for it
   * also gets the error back to show (`fromDialog`). `quiet` leaves a failure to the caller (double-click checkout).
   */
  const runRef = async (action: GitRefAction, fromDialog = false, quiet = false) => {
    setActing("ref");
    setWorking(workingLabel(action));
    setError(null);
    try {
      const result = await api.gitRefAction(repoId, action);
      if (action.op === "create-branch") setNaming(null);
      if (result.conflicts) {
        notify(false, "Merge stopped on conflicts", "Resolve the conflicted files, then Commit and Merge, or Abort Merge.");
      } else notify(true, outcomeLabel(action, true));
    } catch (e) {
      if (!quiet) failed(action, e);
      if (fromDialog) throw e;
    } finally {
      setActing(null);
      details.current.clear();
      const g = await load(limit);
      // A merge that stopped on conflicts: open the WIP panel, where they're resolved (or the merge aborted).
      if (action.op === "merge" && g?.wip?.merging) {
        setCompare(null);
        setCompareFile(null);
        setOpenFile(null);
        setSelected(WIP);
      }
      setWorking(null);
    }
  };

  /**
   * Double click on a branch (label or sidebar row): check it out. A refusal shows as an alert. A remote branch
   * whose same-named local branch is at another commit and not just behind it (that one is fast-forwarded) asks
   * first, in the bar above the graph: a new branch here, or the local one reset to it.
   */
  const checkout = async (ref: string, choice?: CheckoutChoice) => {
    if (acting !== null || !graph || ref === graph.head) return;
    const inTheWay = choice ? null : localBranchInTheWay(graph, ref);
    if (inTheWay) {
      setLocalExists(inTheWay);
      return;
    }
    setLocalExists(null);
    try {
      await runRef({ op: "checkout", ref, ...choice }, true, true);
    } catch (e) {
      setCheckoutAlert({ ref, message: errorMessage(e) });
    }
  };

  const compareWith = async (commit: string) => {
    setError(null);
    try {
      const result = await api.compareCommit(repoId, commit);
      setSelected(null);
      setOpenFile(null);
      setWipFile(null);
      setCompare(result);
      setCompareFile(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const rebaseDone = (ok: boolean, message?: string) => {
    if (!ok) {
      notify(false, outcomeLabel({ op: "interactive-rebase" }, false), message);
      return;
    }
    notify(true, outcomeLabel({ op: "interactive-rebase", ref: rebaseOnto ?? undefined }, true));
    setRebaseOnto(null);
    details.current.clear();
    setWorking("Reading the graph…");
    void load(limit).finally(() => setWorking(null));
  };

  return {
    act,
    runRef,
    checkout,
    compareWith,
    rebaseDone,
    localExists,
    setLocalExists,
    checkoutAlert,
    setCheckoutAlert,
  };
}
