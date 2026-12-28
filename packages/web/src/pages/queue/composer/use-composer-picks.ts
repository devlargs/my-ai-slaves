import { type AccountView, NO_REPO, type ProviderId, type RepoView, type TaskMode } from "@my-ai-slaves/shared";
import { useEffect, useMemo, useState } from "react";
import type { RepoSelection } from "@/components/repo-picker";
import { useStore } from "@/lib/store";
import { storageGet, storageRemove, storageSet } from "@/lib/utils";
import { CHAIN, DEFAULT_PICK, EFFORT_KEY, EXTRA_REPOS_KEY, MODEL_KEY, REPO_KEY, storedExtras } from "../drafts";
import { notClaude, parseEffort, reconcileRepos } from "./composer.utils";

export interface ComposerPicks {
  repo: string | undefined;
  extras: string[];
  /** No repository: an Ask-only question, run in an empty scratch folder on this computer. */
  bare: boolean;
  selectRepos: (selection: RepoSelection) => void;
  /** The subscriptions that can take the task. */
  accounts: AccountView[];
  account: string;
  setAccount: (account: string) => void;
  model: string;
  setModel: (model: string) => void;
  pickModel: (model: string) => void;
  effort: string;
  setEffort: (effort: string) => void;
  pickEffort: (effort: string) => void;
  mode: TaskMode;
  setMode: (mode: TaskMode) => void;
  pickedProvider: ProviderId | undefined;
  /** Sent to a Cursor or Gemini account: no model or effort to pick. */
  cursorOnly: boolean;
  /** A task with no repository has no account chain: its subscription must be picked. */
  needsAccount: boolean;
}

/** The composer's pickers: repos, account, model, effort and mode (repos are remembered; model and effort until a task is queued). */
export function useComposerPicks(repos: RepoView[] | undefined): ComposerPicks {
  const allAccounts = useStore((s) => s.accounts);
  const [repo, setRepo] = useState<string | undefined>(() => storageGet(REPO_KEY) ?? undefined);
  // No repository: an Ask-only question, run in an empty scratch folder on this computer, on the subscription you pick.
  const bare = repo === NO_REPO;
  // Such a task runs here, so only this computer's subscriptions can take it.
  const accounts = useMemo(() => (bare ? allAccounts.filter((a) => !a.host) : allAccounts), [allAccounts, bare]);
  // Cross-repo work: other repos (same machine) opened alongside the main one.
  const [extras, setExtras] = useState<string[]>(storedExtras);
  // Set by the picker's Clear button: no repo ticked until one is picked again (no fallback to the first).
  const [cleared, setCleared] = useState(false);
  const selectRepos = ({ main, extras: next }: RepoSelection) => {
    setRepo(main);
    setExtras(next);
    setCleared(!main);
    if (main) storageSet(REPO_KEY, main);
    storageSet(EXTRA_REPOS_KEY, JSON.stringify(next));
  };
  const [account, setAccount] = useState<string>(CHAIN);
  // Claude Code's --model / --effort for this task; the pick is remembered until the task is queued.
  const [model, setModel] = useState<string>(() => storageGet(MODEL_KEY) || DEFAULT_PICK);
  const [effort, setEffort] = useState<string>(() => parseEffort(storageGet(EFFORT_KEY)));
  // Ask (read-only) / Plan (no edits) / Auto. Not remembered: every new task starts on Auto.
  const [mode, setMode] = useState<TaskMode>("auto");
  const pickModel = (value: string) => {
    setModel(value);
    if (value === DEFAULT_PICK) storageRemove(MODEL_KEY);
    else storageSet(MODEL_KEY, value);
  };
  const pickEffort = (value: string) => {
    setEffort(value);
    if (value === DEFAULT_PICK) storageRemove(EFFORT_KEY);
    else storageSet(EFFORT_KEY, value);
  };

  // Fall back to the first repo when the remembered one is gone; drop other repos that can't go with it.
  useEffect(() => {
    if (!repos || cleared) return;
    if (bare) {
      if (extras.length > 0) setExtras([]);
      return;
    }
    const next = reconcileRepos(repos, repo, extras);
    if (next.main !== repo) setRepo(next.main);
    if (next.extras.length !== extras.length) setExtras(next.extras);
  }, [repos, repo, extras, cleared, bare]);
  // A subscription that can't take a no-repo task (on an SSH host): pick again.
  useEffect(() => {
    if (account !== CHAIN && !accounts.some((a) => a.id === account)) setAccount(CHAIN);
  }, [accounts, account]);

  const pickedProvider = accounts.find((a) => a.id === account)?.provider;
  return {
    repo,
    extras,
    bare,
    selectRepos,
    accounts,
    account,
    setAccount,
    model,
    setModel,
    pickModel,
    effort,
    setEffort,
    pickEffort,
    mode,
    setMode,
    pickedProvider,
    cursorOnly: notClaude(pickedProvider),
    needsAccount: bare && account === CHAIN,
  };
}
