import type { TaskView } from "@my-ai-slaves/shared";
import { useMemo } from "react";
import { api, attempt } from "@/lib/api";
import { getState, setTasks } from "@/lib/store";
import { reorderTasks, sortableIds } from "./queue-list.utils";

export interface QueueListState {
  pendingIds: Set<string>;
  reorder: (ids: string[]) => Promise<void>;
}

/** Drag to reorder: shown at once, put back if the server refuses. */
export function useQueueList(tasks: TaskView[], reorderable: boolean): QueueListState {
  const pendingIds = useMemo(() => sortableIds(tasks, reorderable), [tasks, reorderable]);

  const reorder = async (ids: string[]) => {
    const previous = getState().tasks;
    setTasks(reorderTasks(previous, ids));
    const ok = await attempt(api.orderTasks(ids));
    if (ok === undefined) setTasks(previous);
  };

  return { pendingIds, reorder };
}
