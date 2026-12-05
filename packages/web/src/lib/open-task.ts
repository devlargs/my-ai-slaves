/** A task another page asks the Queue page to open (a reply sent from History, a task queued from the commit graph). */
let pending: string | null = null;

/** Fired when a task is asked for, so a Queue page that's already showing opens it too. */
export const OPEN_TASK_EVENT = "slaves:open-task";

export function openTaskInQueue(id: string): void {
  pending = id;
  location.hash = "#/queue";
  window.dispatchEvent(new CustomEvent<string>(OPEN_TASK_EVENT, { detail: id }));
}

/** The task to open, once: the Queue page reads it when it mounts. */
export function takeTaskToOpen(): string | null {
  const id = pending;
  pending = null;
  return id;
}
