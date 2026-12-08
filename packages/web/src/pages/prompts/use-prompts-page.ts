import type { SavedPromptView } from "@my-ai-slaves/shared";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { replacePrompt, sortByName, toggleInSet } from "@/pages/prompts/prompts.utils";

export interface PromptsPageModel {
  prompts: SavedPromptView[] | undefined;
  sorted: SavedPromptView[] | undefined;
  adding: boolean;
  setAdding: (open: boolean) => void;
  isExpanded: (id: string) => boolean;
  toggle: (id: string) => void;
  created: (p: SavedPromptView) => void;
  saved: (p: SavedPromptView) => void;
  deleted: () => void;
}

/** The saved prompt library, which rows are open, and the New prompt dialog. */
export function usePromptsPage(): PromptsPageModel {
  const { data: prompts, setData, reload } = useApi<SavedPromptView[]>(() => api.getPrompts(), [], "prompts");
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpanded((prev) => toggleInSet(prev, id));

  const sorted = useMemo(() => (prompts ? sortByName(prompts) : undefined), [prompts]);

  return {
    prompts,
    sorted,
    adding,
    setAdding,
    isExpanded: (id) => expanded.has(id),
    toggle,
    created: (p) => {
      setAdding(false);
      setExpanded((prev) => new Set(prev).add(p.id));
      void reload();
    },
    saved: (saved) => setData((list) => replacePrompt(list, saved)),
    deleted: () => void reload(),
  };
}
