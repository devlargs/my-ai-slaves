import type { PromptPreviewResponse } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import type { PreviewRequest } from "./composer.types";

export interface PromptPreviewState {
  result: PromptPreviewResponse | null;
  error: string | null;
}

/** The exact text the task would send, fetched again (debounced) as the message and its picks change. */
export function usePromptPreview({
  repo,
  message,
  attachmentIds,
  promptIds,
  repoPromptIds,
  extraRepos,
  extraRepoPromptIds,
}: PreviewRequest): PromptPreviewState {
  const debounced = useDebounced(message, 300);
  const [result, setResult] = useState<PromptPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: arrays are compared by content, not identity
  useEffect(() => {
    let cancelled = false;
    if (!debounced.trim() && attachmentIds.length === 0) {
      setResult(null);
      setError(null);
      return;
    }
    api
      .previewPrompt({ repo, message: debounced, attachmentIds, promptIds, repoPromptIds, extraRepos, extraRepoPromptIds })
      .then((r) => {
        if (!cancelled) {
          setResult(r);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [repo, debounced, attachmentIds.join(","), promptIds.join(","), repoPromptIds?.join(","), extraRepos.join(","), JSON.stringify(extraRepoPromptIds)]);

  return { result, error };
}
