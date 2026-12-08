import { useEffect } from "react";
import type { PromptSection } from "@/components/prompt-picker/prompt-picker.types";
import { pruneTicked } from "@/components/prompt-picker/prompt-picker.utils";

export interface PruneProps {
  section: PromptSection;
}

/** A prompt deleted elsewhere can't stay ticked (the server would refuse the task). */
export function Prune({ section: { source, bound } }: PruneProps): null {
  const { prompts, loadedFor } = source;
  const { setIds } = bound;
  useEffect(() => {
    if (loadedFor === null) return;
    setIds((prev) => pruneTicked(prev, prompts));
  }, [prompts, loadedFor, setIds]);
  return null;
}
