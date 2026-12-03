/**
 * The queue as it is shown: every running task at the very top (in queue order), then the rest in queue order.
 * Only the view changes; the stored order (and what runs next) is untouched.
 */
export function runningFirst<T extends { status: string }>(tasks: T[]): T[] {
  const running = tasks.filter((t) => t.status === "running");
  if (running.length === 0) return tasks;
  return [...running, ...tasks.filter((t) => t.status !== "running")];
}
