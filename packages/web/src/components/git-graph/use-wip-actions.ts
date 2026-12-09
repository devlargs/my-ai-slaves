import type { CommitFile, GitCommitRequest } from "@my-ai-slaves/shared";
import { composeCommitsTask } from "@/components/git-graph/compose-commits";
import { errorMessage, headCommit, indexPaths } from "@/components/git-graph/git-graph.utils";
import type { GraphData } from "@/components/git-graph/use-graph-data";
import type { GraphSelection } from "@/components/git-graph/use-graph-selection";
import { outcomeLabel, workingLabel } from "@/components/git-graph/action-labels";
import { api } from "@/lib/api";
import { openTaskInQueue } from "@/lib/open-task";

export interface WipActionDeps {
  repoId: string;
  onOpenChange: (open: boolean) => void;
  data: GraphData;
  selection: GraphSelection;
  notify: (ok: boolean, title: string, message?: string) => void;
}

export interface WipActions {
  stageFiles: (stage: boolean, files: CommitFile[] | null) => Promise<void>;
  commitStaged: (input: GitCommitRequest) => Promise<boolean>;
  composeCommits: () => Promise<void>;
  abortMerge: () => Promise<void>;
}

/** The WIP panel's actions: stage / unstage, commit, hand the committing to the AI, abort a merge. */
export function useWipActions({ repoId, onOpenChange, data, selection, notify }: WipActionDeps): WipActions {
  const { load, limit, setWorking } = data;
  const { setSelected, setWipFile, setWipBusy, setWipActionError, bumpWip } = selection;
  const failed = (action: Parameters<typeof outcomeLabel>[0], e: unknown) => notify(false, outcomeLabel(action, false), errorMessage(e));

  /** Stage / unstage files (null = all), then read the WIP files again. */
  const stageFiles = async (stage: boolean, files: CommitFile[] | null) => {
    setWipBusy(true);
    setWipActionError(null);
    try {
      const paths = indexPaths(stage, files);
      if (stage) await api.gitStage(repoId, paths);
      else await api.gitUnstage(repoId, paths);
    } catch (e) {
      setWipActionError(errorMessage(e));
    } finally {
      setWipBusy(false);
      bumpWip();
    }
  };

  const commitStaged = async (input: GitCommitRequest): Promise<boolean> => {
    setWipBusy(true);
    setWorking(workingLabel("commit"));
    setWipActionError(null);
    try {
      await api.gitCommit(repoId, input);
      notify(true, outcomeLabel("commit", true));
    } catch (e) {
      setWipActionError(errorMessage(e));
      failed("commit", e);
      setWipBusy(false);
      setWorking(null);
      return false;
    }
    setWipBusy(false);
    setWipFile(null);
    const g = await load(limit);
    setWorking(null);
    // Nothing left to commit: show the new commit, as GitKraken does.
    if (g && !g.wip) setSelected(headCommit(g.commits)?.hash ?? null);
    return true;
  };

  // The AI does the committing in a task of its own (its message is all it's told); the graph closes and the Queue opens it.
  const composeCommits = async () => {
    setWipActionError(null);
    try {
      const task = await api.createTask(composeCommitsTask(repoId));
      onOpenChange(false);
      openTaskInQueue(task.id);
    } catch (e) {
      setWipActionError(errorMessage(e));
    }
  };

  /** Abort Merge: back to how the repo was before the merge. */
  const abortMerge = async () => {
    setWipBusy(true);
    setWorking(workingLabel({ op: "merge-abort" }));
    setWipActionError(null);
    try {
      await api.gitRefAction(repoId, { op: "merge-abort" });
      setWipFile(null);
      notify(true, outcomeLabel({ op: "merge-abort" }, true));
    } catch (e) {
      setWipActionError(errorMessage(e));
      failed({ op: "merge-abort" }, e);
    } finally {
      setWipBusy(false);
      await load(limit);
      setWorking(null);
    }
  };

  return { stageFiles, commitStaged, composeCommits, abortMerge };
}
