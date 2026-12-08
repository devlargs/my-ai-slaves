import type { RepoPromptView as RepoPrompt } from "@my-ai-slaves/shared";
import { type Dispatch, type SetStateAction, useState } from "react";
import { reorderByIds, toggleId } from "@/components/repo-prompts/repo-prompts.utils";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";

export interface RepoPromptsEditorModel {
  prompts: RepoPrompt[] | undefined;
  adding: boolean;
  setAdding: Dispatch<SetStateAction<boolean>>;
  expanded: Set<string>;
  toggle: (id: string) => void;
  replace: (saved: RepoPrompt) => void;
  reorder: (ids: string[]) => Promise<void>;
  reload: () => Promise<RepoPrompt[] | undefined>;
  /** A new prompt was added: close the form, reload, and open the new one. */
  created: (p: RepoPrompt) => void;
}

/** A repo's prompts: loading, which are opened, adding, saving and reordering. */
export function useRepoPromptsEditor(repoId: string): RepoPromptsEditorModel {
  const { data: prompts, setData, reload } = useApi<RepoPrompt[]>(() => api.getRepoPrompts(repoId), [repoId], `repo-prompts:${repoId}`);
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpanded((prev) => toggleId(prev, id));
  const replace = (saved: RepoPrompt) => setData((list) => list?.map((p) => (p.id === saved.id ? saved : p)));

  const reorder = async (ids: string[]) => {
    const previous = prompts ?? [];
    setData(reorderByIds(previous, ids));
    if ((await attempt(api.orderRepoPrompts(repoId, ids))) === undefined) setData(previous);
  };

  const created = (p: RepoPrompt) => {
    setAdding(false);
    void reload();
    setExpanded((prev) => new Set(prev).add(p.id));
  };

  return { prompts, adding, setAdding, expanded, toggle, replace, reorder, reload, created };
}
