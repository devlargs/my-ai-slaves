import type { RepoGraph, RepoPullRequests } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/components/git-graph/git-graph.utils";
import { PAGE } from "@/components/git-graph/layout";
import { type GraphView, storedView, viewKey } from "@/components/git-graph/view-state";
import { api } from "@/lib/api";
import { ws } from "@/lib/store";
import { storageSet } from "@/lib/utils";
import { isWindowActive, onWindowActive } from "@/lib/window-active";

export interface GraphData {
  view: GraphView;
  setView: (next: GraphView) => void;
  graph: RepoGraph | null;
  setGraph: Dispatch<SetStateAction<RepoGraph | null>>;
  limit: number;
  setLimit: Dispatch<SetStateAction<number>>;
  loading: boolean;
  error: string | null;
  setError: Dispatch<SetStateAction<string | null>>;
  /** What the overlay over the panes says while an action runs and the graph is read again; null = no overlay. */
  working: string | null;
  setWorking: Dispatch<SetStateAction<string | null>>;
  load: (n: number) => Promise<RepoGraph | null>;
  /** The sidebar's Pull Requests: read when the graph opens and on its refresh button (never polled). */
  pulls: RepoPullRequests | null;
  pullsLoading: boolean;
  loadPulls: () => Promise<void>;
}

/** The repo's graph, its pull requests and the remembered view, read while the graph is open. */
export function useGraphData(repoId: string, open: boolean): GraphData {
  const [limit, setLimit] = useState(PAGE);
  const [graph, setGraph] = useState<RepoGraph | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [pulls, setPulls] = useState<RepoPullRequests | null>(null);
  const [pullsLoading, setPullsLoading] = useState(false);
  const pullsFor = useRef(repoId);
  const [view, setViewState] = useState<GraphView>(() => storedView(repoId));
  useEffect(() => setViewState(storedView(repoId)), [repoId]);
  const setView = (next: GraphView) => {
    setViewState(next);
    storageSet(viewKey(repoId), JSON.stringify(next));
  };

  /** Bumped by every read: only the latest one's answer is shown (a refresh from outside can overlap an action's). */
  const loadSeq = useRef(0);
  const load = async (n: number): Promise<RepoGraph | null> => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const g = await api.getRepoGraph(repoId, n);
      if (seq !== loadSeq.current) return g;
      setGraph(g);
      return g;
    } catch (e) {
      if (seq === loadSeq.current) setError(errorMessage(e));
      return null;
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };
  // What a refresh from outside reads with (the effect below keeps one listener while the graph is open).
  const latest = useRef({ load, limit, busy: false });
  latest.current = { load, limit, busy: working !== null };

  // Changes made outside the app (git in a terminal, an editor, a task's agent) show on their own: the server
  // watches the repo's git folder while the graph is open, and the graph is read again when the window comes
  // back to the front (that also catches edited files, and SSH repos, which aren't watched). An action running
  // here reads it again when it's done.
  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      const { load: read, limit: n, busy } = latest.current;
      if (!busy) void read(n);
    };
    const stopWatching = ws.subscribeRepoGit(repoId);
    // While the window isn't active the re-read waits: becoming active reads it once (below).
    const stopListening = ws.addListener((msg) => {
      if (msg.type === "repo.changed" && msg.repoId === repoId && isWindowActive()) refresh();
    });
    const stopFocus = onWindowActive((active) => active && refresh());
    return () => {
      stopWatching();
      stopListening();
      stopFocus();
    };
  }, [open, repoId]);

  const loadPulls = async () => {
    const id = repoId;
    pullsFor.current = id;
    setPullsLoading(true);
    try {
      const res = await api.getRepoPulls(id);
      if (pullsFor.current === id) setPulls(res);
    } catch (e) {
      if (pullsFor.current === id) setPulls({ slug: null, pulls: [], error: errorMessage(e) });
    } finally {
      if (pullsFor.current === id) setPullsLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: read once per open repo
  useEffect(() => {
    setPulls(null);
    if (open) void loadPulls();
  }, [open, repoId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when opened or when more commits are asked for
  useEffect(() => {
    if (open) void load(limit);
  }, [open, limit, repoId]);

  return {
    view,
    setView,
    graph,
    setGraph,
    limit,
    setLimit,
    loading,
    error,
    setError,
    working,
    setWorking,
    load,
    pulls,
    pullsLoading,
    loadPulls,
  };
}
