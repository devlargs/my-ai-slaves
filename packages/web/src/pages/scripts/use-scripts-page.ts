import type { RunningScript } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api, attempt } from "@/lib/api";
import { toggleOpen, withId, withoutId } from "@/pages/scripts/scripts.utils";
import { useRunningScripts } from "@/pages/scripts/use-running-scripts";

export interface ScriptsPageModel {
  scripts: RunningScript[] | null;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  isStopping: (id: string) => boolean;
  stop: (s: RunningScript) => Promise<void>;
  isRerunning: (id: string) => boolean;
  rerun: (s: RunningScript) => Promise<void>;
  refreshing: boolean;
  refresh: () => Promise<void>;
}

/** The running scripts with their ports, which row is open, and the Re-run / Stop / Refresh actions. */
export function useScriptsPage(): ScriptsPageModel {
  const { scripts, reload } = useRunningScripts(true);
  const [open, setOpen] = useState<string | null>(null);
  const [stopping, setStopping] = useState<Set<string>>(new Set());
  const [rerunning, setRerunning] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);

  const stop = async (s: RunningScript) => {
    setStopping((prev) => withId(prev, s.id));
    await attempt(api.stopRepoScript(s.repoId, s.script));
    setStopping((prev) => withoutId(prev, s.id));
  };

  /** Stop, then (the stop answers once the run has ended) start the same script again. */
  const rerun = async (s: RunningScript) => {
    setRerunning((prev) => withId(prev, s.id));
    const stopped = await attempt(api.stopRepoScript(s.repoId, s.script));
    if (stopped) await attempt(api.runRepoScript(s.repoId, s.script));
    setRerunning((prev) => withoutId(prev, s.id));
  };

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  return {
    scripts,
    isOpen: (id) => open === id,
    toggle: (id) => setOpen((cur) => toggleOpen(cur, id)),
    isStopping: (id) => stopping.has(id),
    stop,
    isRerunning: (id) => rerunning.has(id),
    rerun,
    refreshing,
    refresh,
  };
}
