import { useEffect, useState } from "react";
import { COMPOSE_POLL_MS, COMPOSING_LABEL, composeStep } from "@/components/git-graph/compose-commits";
import { errorMessage } from "@/components/git-graph/git-graph.utils";
import type { GraphData } from "@/components/git-graph/use-graph-data";
import type { GraphSelection } from "@/components/git-graph/use-graph-selection";
import { api } from "@/lib/api";

export interface ComposeCommitsDeps {
  repoId: string;
  open: boolean;
  data: GraphData;
  selection: GraphSelection;
}

export interface ComposeCommitsState {
  /** The AI is composing commits in this repo (the graph is covered and nothing in it can be clicked). */
  composing: boolean;
  composeCommits: () => Promise<void>;
}

/**
 * "Compose commits with AI": the AI commits what's staged in the background (no task). While it composes, the
 * working overlay covers the graph; once it's done, the graph is read again.
 */
export function useComposeCommits({ repoId, open, data, selection }: ComposeCommitsDeps): ComposeCommitsState {
  const { load, limit, setWorking } = data;
  const { setWipActionError, bumpWip } = selection;
  const [composing, setComposing] = useState(false);

  // Opened while the AI still composes (started before the graph was closed): cover it again until it's done.
  useEffect(() => {
    setComposing(false);
    if (!open) return;
    let live = true;
    api.getComposeStatus(repoId).then(
      (s) => live && s.composing && setComposing(true),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [open, repoId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per compose (load and limit are read when it ends)
  useEffect(() => {
    if (!composing) return;
    setWorking(COMPOSING_LABEL);
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const step = composeStep(await api.getComposeStatus(repoId).catch(() => null));
      if (!live) return;
      if (step.kind === "wait") {
        timer = setTimeout(poll, COMPOSE_POLL_MS);
        return;
      }
      if (step.error) setWipActionError(step.error);
      bumpWip();
      await load(limit);
      if (!live) return;
      setWorking(null);
      setComposing(false);
    };
    timer = setTimeout(poll, COMPOSE_POLL_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      setWorking((w) => (w === COMPOSING_LABEL ? null : w));
    };
  }, [composing, repoId]);

  const composeCommits = async (): Promise<void> => {
    setWipActionError(null);
    try {
      await api.composeCommits(repoId);
      setComposing(true);
    } catch (e) {
      setWipActionError(errorMessage(e));
    }
  };

  return { composing, composeCommits };
}
