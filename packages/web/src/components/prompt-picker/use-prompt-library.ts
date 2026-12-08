import type { SavedPromptView } from "@my-ai-slaves/shared";
import { useCallback, useEffect, useState } from "react";
import type { PromptSource } from "@/components/prompt-picker/prompt-picker.types";
import { api } from "@/lib/api";

/** The saved prompt library, refetched whenever a picker opens so edits elsewhere show up. */
export function usePromptLibrary(): PromptSource {
  const [prompts, setPrompts] = useState<SavedPromptView[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const reload = useCallback(() => {
    api
      .getPrompts()
      .then((list) => {
        setPrompts(list);
        setLoadedFor("library");
      })
      .catch(() => {});
  }, []);
  useEffect(reload, [reload]);
  return { prompts, loadedFor, reload };
}
