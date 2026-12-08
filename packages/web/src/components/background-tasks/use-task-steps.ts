import type { RefObject } from "react";
import { useEffect, useState } from "react";
import { STEP_WINDOW } from "@/components/background-tasks/background-tasks.types";
import { useStickToBottom } from "@/lib/stick-to-bottom";
import type { BackgroundTask, LiveItem } from "@/lib/store";

export interface TaskSteps {
  ref: RefObject<HTMLDivElement | null>;
  /** How many earlier steps aren't rendered yet. */
  hidden: number;
  shown: LiveItem[];
  showEarlier: () => void;
}

/** A background task's steps: the newest few rendered (more on demand), following new ones as they come. */
export function useTaskSteps(task: BackgroundTask): TaskSteps {
  const [limit, setLimit] = useState(STEP_WINDOW);
  const { ref, pin, release } = useStickToBottom<HTMLDivElement>(task.id);
  const itemCount = task.items.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow new steps as they come
  useEffect(() => pin(), [itemCount, task.summary]);
  const hidden = Math.max(0, task.items.length - limit);
  const shown = hidden > 0 ? task.items.slice(hidden) : task.items;
  const showEarlier = () => {
    release();
    setLimit((n) => n + STEP_WINDOW * 2);
  };
  return { ref, hidden, shown, showEarlier };
}
