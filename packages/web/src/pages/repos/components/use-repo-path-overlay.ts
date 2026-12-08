import type { RepoView } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api } from "@/lib/api";
import { clearApiCache, refreshRepoNames } from "@/lib/hooks";
import { PLATFORM_HERE } from "@/lib/machine";
import { errorText } from "../repos.utils";

export interface RepoPathOverlayState {
  path: string;
  setPath: (path: string) => void;
  browsing: boolean;
  setBrowsing: (browsing: boolean) => void;
  busy: boolean;
  error: string | null;
  hideHere: () => Promise<void>;
  save: (value: string) => Promise<void>;
}

export function useRepoPathOverlay(
  repo: RepoView,
  onEditing: (editing: boolean) => void,
  onFixed: (repo: RepoView) => void,
  onHidden: () => void,
): RepoPathOverlayState {
  const [path, setPath] = useState(repo.needsPath ? "" : repo.path);
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hideHere = async () => {
    if (!PLATFORM_HERE) return;
    setBusy(true);
    setError(null);
    try {
      await api.setVisibility({ kind: "repo", id: repo.id, hidden: true, platform: PLATFORM_HERE });
      // Pages remember what they last showed: forget it, so the hidden repo doesn't flash on the next visit.
      clearApiCache();
      void refreshRepoNames();
      onHidden();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async (value: string) => {
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const fixed = await api.setRepoPath(repo.id, value.trim());
      onEditing(false);
      onFixed(fixed);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { path, setPath, browsing, setBrowsing, busy, error, hideHere, save };
}
