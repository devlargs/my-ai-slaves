import type { RepoPrompt } from "@my-ai-slaves/shared";
import { useCallback, useEffect, useState } from "react";
import type { PromptSource } from "@/components/prompt-picker/prompt-picker.types";
import { api } from "@/lib/api";

/** One repo's prompts (from the Repos page). Switching repos clears the list until the new one loads. */
export function useRepoPrompts(repo: string | undefined): PromptSource {
  const [state, setState] = useState<{ repo: string | null; prompts: RepoPrompt[] }>({ repo: null, prompts: [] });
  const reload = useCallback(() => {
    if (!repo) return;
    api
      .getRepoPrompts(repo)
      .then((prompts) => setState({ repo, prompts }))
      .catch(() => {});
  }, [repo]);
  useEffect(() => {
    setState({ repo: null, prompts: [] });
    reload();
  }, [reload]);
  return { prompts: state.prompts, loadedFor: state.repo, reload };
}
