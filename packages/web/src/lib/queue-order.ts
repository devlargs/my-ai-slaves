/** The statuses the queue groups at the top, in the order shown; every other status follows, in queue order. */
const GROUP_ORDER = ["running", "pending", "needs-review"];

/**
 * The queue as it is shown: pinned tasks first, then running tasks, then pending, then needing review, then everything else
 * (interrupted, drafts…), each group in queue order. Only the view changes; the stored order (and what runs next)
 * is untouched.
 */
export function byStatusGroup<T extends { status: string; pinned?: boolean }>(tasks: T[]): T[] {
  const rank = (t: T) => {
    if (t.pinned) return -1;
    const i = GROUP_ORDER.indexOf(t.status);
    return i === -1 ? GROUP_ORDER.length : i;
  };
  // Array.prototype.sort is stable, so each group keeps the queue order.
  return [...tasks].sort((a, b) => rank(a) - rank(b));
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
