import type { TaskView } from "@my-ai-slaves/shared";

/** A message sent too soon can go back to the composer until the conversation has moved on (a reply). */
export const editable = (task: TaskView): boolean =>
  ["pending", "running", "interrupted"].includes(task.status) &&
  task.replies.length === 0 &&
  task.pendingReply === null &&
  !task.waitingReply;

/** The note under a reply box: a running or pending task's reply waits for its run to end. */
export const replyNote = (resumes: boolean, waits: boolean): string =>
  waits
    ? "Sent when the current run ends."
    : resumes
      ? "Continues the same session. Base and repo prompts aren't re-sent."
      : "Starts a new session in the queue.";

/** The reply waiting to be sent, shown on the row: one sent while it ran, else the one queued to resume. */
export const queuedReply = (task: TaskView): string | null => task.waitingReply?.message ?? task.pendingReply;

/** A reply that can still be taken back: one waiting for the run, or one queued that hasn't started. */
export const replyCancellable = (task: TaskView): boolean =>
  Boolean(task.waitingReply) || (task.status === "pending" && task.pendingReply !== null);

/** The ids of the tasks that can be dragged into a new order: pending ones, and none while the list is filtered. */
export function sortableIds(tasks: TaskView[], reorderable: boolean): Set<string> {
  return new Set(reorderable ? tasks.filter((t) => t.status === "pending").map((t) => t.id) : []);
}

/** The tasks in a new order (`ids`), dropping ids no longer in the list. */
export function reorderTasks(tasks: TaskView[], ids: string[]): TaskView[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return ids.map((id) => byId.get(id)).filter((t): t is TaskView => Boolean(t));
}

/** Every repo a task works in (main first). */
export const taskRepos = (task: TaskView): string[] => [task.repo, ...task.extraRepos.map((x) => x.repo)];

