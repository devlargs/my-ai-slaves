import type { TaskMode } from "@my-ai-slaves/shared";
import { useState } from "react";
import { api, attempt } from "@/lib/api";
import { useApi, useTaskSubscription } from "@/lib/hooks";
import { openTaskInQueue } from "@/lib/open-task";
import { lastTaskMode, resumesSession } from "@/pages/history/history.utils";

export interface HistoryDetailModel {
  tab: string;
  setTab: (tab: string) => void;
  /** The task's activity has loaded (the reply box waits for it). */
  loaded: boolean;
  resumes: boolean;
  mode: TaskMode;
  restore: () => void;
}

/** An ended task's view: its live subscription, the open tab, and what a reply would resume. */
export function useHistoryDetail(taskId: string): HistoryDetailModel {
  useTaskSubscription(taskId);
  const [tab, setTab] = useState("live");
  // The same request the History tab makes: whether a session was recorded to resume, and the task's mode.
  const { data: entries } = useApi(() => api.taskHistory(taskId), [taskId], `task-history:${taskId}`);
  const restore = () =>
    void attempt(api.restoreTask(taskId)).then((ok) => {
      if (ok !== undefined) openTaskInQueue(taskId);
    });
  return {
    tab,
    setTab,
    loaded: entries !== undefined,
    resumes: resumesSession(entries),
    mode: lastTaskMode(entries),
    restore,
  };
}
