import { shownStatus, type TaskMode, type TaskStatus } from "@my-ai-slaves/shared";

/** The statuses the queue groups at the top, in the order shown; every other status follows, in queue order. */
const GROUP_ORDER = ["running", "pending", "needs-review", "answered"];

/**
 * The queue as it is shown: pinned tasks first, then running tasks, then pending, then needing review, then answered, then everything else
 * (interrupted, drafts…), each group in queue order. Only the view changes; the stored order (and what runs next)
 * is untouched.
 */
export function byStatusGroup<T extends Filterable>(tasks: T[]): T[] {
  const rank = (t: T) => {
    if (t.pinned) return -1;
    const i = GROUP_ORDER.indexOf(shownStatus(t));
    return i === -1 ? GROUP_ORDER.length : i;
  };
  // Array.prototype.sort is stable, so each group keeps the queue order.
  return [...tasks].sort((a, b) => rank(a) - rank(b));
}

/** The queue's filters, in the order listed: "pinned" = pinned tasks (any status), "needs-review" and "answered" = those not pinned, the rest = that status. */
export const QUEUE_FILTER_STATUSES = ["pinned", "running", "pending", "needs-review", "answered", "interrupted", "draft"] as const;
export type QueueFilterStatus = (typeof QUEUE_FILTER_STATUSES)[number];

type Filterable = { status: TaskStatus; mode: TaskMode; pinned?: boolean };

function matches(t: Filterable, filter: QueueFilterStatus): boolean {
  if (filter === "pinned") return t.pinned === true;
  // A pinned one is kept on purpose, so it's listed under Pinned (and All), not among those left to look at.
  if ((filter === "needs-review" || filter === "answered") && t.pinned) return false;
  return shownStatus(t) === filter;
}

/** How many tasks each filter keeps, for the dropdown (every filter listed, zero included). */
export function statusCounts(tasks: Filterable[]): Record<QueueFilterStatus, number> {
  const counts = Object.fromEntries(QUEUE_FILTER_STATUSES.map((s) => [s, 0])) as Record<QueueFilterStatus, number>;
  for (const t of tasks) for (const f of QUEUE_FILTER_STATUSES) if (matches(t, f)) counts[f] += 1;
  return counts;
}

/** The tasks any of the ticked filters keeps; none ticked = every task. */
export function filterByStatus<T extends Filterable>(tasks: T[], filters: readonly QueueFilterStatus[]): T[] {
  return filters.length === 0 ? tasks : tasks.filter((t) => filters.some((f) => matches(t, f)));
}

/** How the queue is listed: grouped by status (the default) or by the last thing you sent, newest first. */
export type QueueSort = "grouped" | "latest";

type Dated = { createdAt: string; replies: { at: string }[] };

/** The last time you sent something on a task: when it was queued, or its latest reply if later. */
export function lastSentAt(task: Dated): string {
  // ISO timestamps sort as strings.
  return [task.createdAt, ...task.replies.map((r) => r.at)].sort().at(-1) ?? task.createdAt;
}

/** The tasks newest first by `lastSentAt` (pinned or not); ties keep queue order. Only the view changes. */
export function byLatest<T extends Dated>(tasks: T[]): T[] {
  const at = new Map(tasks.map((t) => [t, lastSentAt(t)]));
  return [...tasks].sort((a, b) => {
    const x = at.get(a) ?? "";
    const y = at.get(b) ?? "";
    return x === y ? 0 : x < y ? 1 : -1;
  });
}
