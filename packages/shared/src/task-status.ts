import type { TaskMode, TaskStatus } from "./schemas/queue";

/** A task's status as shown: a finished Ask or Plan run is "answered" (never stored: the queue file says needs-review). */
export type ShownStatus = TaskStatus | "answered";

type Moded = { status: TaskStatus; mode: TaskMode };

/** Waiting on you with nothing to review: its last run only answered (Ask) or proposed (Plan). */
export function isAnswered(task: Moded): boolean {
  return task.status === "needs-review" && task.mode !== "auto";
}

export function shownStatus(task: Moded): ShownStatus {
  return isAnswered(task) ? "answered" : task.status;
}
