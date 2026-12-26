import type { Repo, RepoView, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api, attempt } from "@/lib/api";
import type { RepoLock } from "../repos.types";
import { repoLock } from "../repos.utils";

export interface RepoCardState extends RepoLock {
  /** The path overlay's editor is open (a path-missing repo). */
  settingPath: boolean;
  setSettingPath: (editing: boolean) => void;
  checking: boolean;
  checkAgain: () => Promise<void>;
  graphOpen: boolean;
  setGraphOpen: (open: boolean) => void;
  terminalOpen: boolean;
  setTerminalOpen: (open: boolean) => void;
  /** Collapsed path-missing card: open it with the path editor showing. */
  startSettingPath: () => void;
  patch: (body: UpdateRepoRequest) => Promise<Repo | undefined>;
}

export function useRepoCard(
  repo: RepoView,
  onChange: (repo: Repo | RepoView) => void,
  onToggle: (() => void) | undefined,
): RepoCardState {
  const lock = repoLock(repo);
  const [settingPath, setSettingPath] = useState(false);
  const [checking, setChecking] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const checkAgain = async () => {
    setChecking(true);
    const fresh = await attempt(api.checkRepo(repo.id));
    setChecking(false);
    if (fresh) onChange(fresh);
  };

  const patch = async (body: UpdateRepoRequest) => {
    const updated = await attempt(api.updateRepo(repo.id, body));
    if (updated) onChange(updated);
    return updated;
  };

  return {
    ...lock,
    settingPath,
    setSettingPath,
    checking,
    checkAgain,
    graphOpen,
    setGraphOpen,
    terminalOpen,
    setTerminalOpen,
    startSettingPath: () => {
      onToggle?.();
      setSettingPath(true);
    },
    patch,
  };
}
