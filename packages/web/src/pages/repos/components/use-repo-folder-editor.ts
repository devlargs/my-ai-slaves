import type { RepoView } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errorText } from "../repos.utils";

export interface RepoFolderEditorState {
  path: string;
  /** Typing or picking a folder clears the last error. */
  edit: (path: string) => void;
  browsing: boolean;
  setBrowsing: (browsing: boolean) => void;
  busy: boolean;
  error: string | null;
  changed: boolean;
  save: () => Promise<void>;
}

export function useRepoFolderEditor(repo: RepoView, onChange: (repo: RepoView) => void): RepoFolderEditorState {
  const [path, setPath] = useState(repo.path);
  useEffect(() => setPath(repo.path), [repo.path]);
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = path.trim() !== "" && path.trim() !== repo.path;
  const save = async () => {
    if (!changed) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await api.setRepoPath(repo.id, path.trim()));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const edit = (next: string) => {
    setPath(next);
    setError(null);
  };
  return { path, edit, browsing, setBrowsing, busy, error, changed, save };
}
