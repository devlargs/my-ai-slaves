import { useEffect, useState } from "react";
import { useNow } from "@/components/live-rows";
import type { BackgroundTask } from "@/lib/store";

export interface BackgroundTasksModel {
  now: number;
  opened: BackgroundTask | null;
  open: (id: string) => void;
  close: () => void;
  runningCount: number;
}

/** Which background task is open, and the clock its durations tick with while any runs. */
export function useBackgroundTasks(tasks: BackgroundTask[], running: boolean): BackgroundTasksModel {
  const [openId, setOpenId] = useState<string | null>(null);
  const ticking = running && tasks.some((t) => t.status === "running");
  const now = useNow(ticking);
  const opened = tasks.find((t) => t.id === openId) ?? null;
  // The list was cleared (the next prompt started): nothing left to show.
  useEffect(() => {
    if (openId !== null && !opened) setOpenId(null);
  }, [openId, opened]);
  const runningCount = tasks.filter((t) => t.status === "running").length;
  return { now, opened, open: setOpenId, close: () => setOpenId(null), runningCount };
}
