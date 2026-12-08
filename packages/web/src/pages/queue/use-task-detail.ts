import type { ActivityEntry, TaskView } from "@my-ai-slaves/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useTaskSubscription } from "@/lib/hooks";
import { latestFirstRunStart } from "@/lib/first-run";
import { type TaskFlags, taskFlags } from "./task-detail.utils";

export interface TaskDetailState extends TaskFlags {
  tab: string;
  setTab: (tab: string) => void;
  /** The task's activity, once loaded. */
  history: ActivityEntry[] | undefined;
  /** The task has run: "View exact text" shows the message as sent, so it isn't repeated under the tabs. */
  ranOnce: boolean;
}

export function useTaskDetail(task: TaskView): TaskDetailState {
  useTaskSubscription(task.id);
  const flags = taskFlags(task);
  const { readOnly } = flags;
  // A finished run stays on Live; the Diff tab is there when you want it.
  const [tab, setTab] = useState("live");
  const history = useApi(() => api.taskHistory(task.id), [task.id, task.updatedAt], `task-history:${task.id}`);
  const ranOnce = history.data ? latestFirstRunStart(history.data) !== undefined : false;

  useEffect(() => {
    if (task.status === "running") setTab("live");
  }, [task.status]);
  useEffect(() => {
    if (readOnly && tab === "diff") setTab("live");
  }, [readOnly, tab]);

  return { ...flags, tab, setTab, history: history.data, ranOnce };
}
