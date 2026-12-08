import type { RepoScripts, ScriptRun } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useState } from "react";
import { withName } from "@/components/repo-scripts/repo-scripts.utils";
import { useScriptRuns } from "@/components/repo-scripts/use-script-runs";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";

export interface RepoScriptsModel {
  data: RepoScripts | null | undefined;
  loading: boolean;
  error: string | null;
  runs: Record<string, ScriptRun>;
  /** Scripts whose output is shown. */
  open: Set<string>;
  setOpenFor: (name: string, value: boolean) => void;
  /** The script whose Run/Stop is waiting on the server. */
  busy: string | null;
  sectionOpen: boolean;
  setSectionOpen: Dispatch<SetStateAction<boolean>>;
  run: (name: string) => Promise<void>;
  stop: (name: string) => Promise<void>;
  scripts: RepoScripts["scripts"];
  /** The package manager that runs them. */
  pm: string;
  runningCount: number;
}

/** A repo's package.json scripts and their runs; loads and listens only while `active`. */
export function useRepoScripts(repoId: string, active: boolean): RepoScriptsModel {
  const { data, loading, error } = useApi<RepoScripts | null>(
    () => (active ? api.getRepoScripts(repoId) : Promise.resolve(null)),
    [repoId, active],
    active ? `repo-scripts:${repoId}` : undefined,
  );
  const runs = useScriptRuns(repoId, active);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [sectionOpen, setSectionOpen] = useState(false);
  const setOpenFor = (name: string, value: boolean) => setOpen((prev) => withName(prev, name, value));

  const run = async (name: string) => {
    setBusy(name);
    setOpenFor(name, true);
    await attempt(api.runRepoScript(repoId, name));
    setBusy(null);
  };
  const stop = async (name: string) => {
    setBusy(name);
    await attempt(api.stopRepoScript(repoId, name));
    setBusy(null);
  };

  const scripts = data?.scripts ?? [];
  const pm = data?.packageManager ?? "npm";
  const runningCount = scripts.filter((s) => runs[s.name]?.status === "running").length;
  return { data, loading, error, runs, open, setOpenFor, busy, sectionOpen, setSectionOpen, run, stop, scripts, pm, runningCount };
}
