/**
 * The queue as it is shown: every running task at the very top (in queue order), then the rest in queue order.
 * Only the view changes; the stored order (and what runs next) is untouched.
 */
export function runningFirst<T extends { status: string }>(tasks: T[]): T[] {
  const running = tasks.filter((t) => t.status === "running");
  if (running.length === 0) return tasks;
  return [...running, ...tasks.filter((t) => t.status !== "running")];
}

/** The queue's status filters, in the order their chips are shown. */
export const QUEUE_FILTER_STATUSES = ["running", "pending", "needs-review", "interrupted", "draft"] as const;
export type QueueFilterStatus = (typeof QUEUE_FILTER_STATUSES)[number];

/** How many tasks have each status, for the filter chips (every status listed, zero included). */
export function statusCounts(tasks: { status: string }[]): Record<QueueFilterStatus, number> {
  const counts = Object.fromEntries(QUEUE_FILTER_STATUSES.map((s) => [s, 0])) as Record<QueueFilterStatus, number>;
  for (const t of tasks) if (t.status in counts) counts[t.status as QueueFilterStatus] += 1;
  return counts;
}

/** The tasks with the picked status; `null` = every task. */
export function filterByStatus<T extends { status: string }>(tasks: T[], status: QueueFilterStatus | null): T[] {
  return status === null ? tasks : tasks.filter((t) => t.status === status);
}
