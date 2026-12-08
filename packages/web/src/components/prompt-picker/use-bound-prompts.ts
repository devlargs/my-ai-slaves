import { useState } from "react";
import type { BoundPrompts } from "@/components/prompt-picker/prompt-picker.types";

/** State for prompts bound to one message. Ids are kept in list order. */
export function useBoundPrompts(): BoundPrompts {
  const [ids, setIds] = useState<string[]>([]);
  return { ids, setIds };
}
