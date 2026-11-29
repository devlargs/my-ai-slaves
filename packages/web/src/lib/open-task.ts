/** A task another page asks the Queue page to open when it shows next (a reply sent from History). */
let pending: string | null = null;

export function openTaskInQueue(id: string): void {
  pending = id;
  location.hash = "#/queue";
}

/** The task to open, once: the Queue page reads it when it mounts. */
export function takeTaskToOpen(): string | null {
  const id = pending;
  pending = null;
  return id;
}
