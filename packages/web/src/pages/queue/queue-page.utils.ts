import { matchesSearch, type TaskView } from "@my-ai-slaves/shared";
import { byStatusGroup, filterByStatus, QUEUE_FILTER_STATUSES, type QueueFilterStatus } from "@/lib/queue-order";
import { STATUS_LABELS, type StatusChip } from "./queue-page.types";

/**
 * The task to open when the open one left the queue: the one that was next in line (or the one before it
 * if it was last), skipping drafts (they open in the composer). Null with nothing left; undefined when the
 * open task is still there or wasn't in the list before (keep the selection as it is).
 */
export function nextAfterRemoval(before: TaskView[], tasks: TaskView[], selectedId: string | null): string | null | undefined {
  if (!selectedId || tasks.some((t) => t.id === selectedId)) return undefined;
  const index = before.findIndex((t) => t.id === selectedId);
  if (index === -1) return undefined;
  const remaining = new Set(tasks.filter((t) => t.status !== "draft").map((t) => t.id));
  const next =
    before.slice(index + 1).find((t) => remaining.has(t.id)) ??
    before
      .slice(0, index)
      .reverse()
      .find((t) => remaining.has(t.id));
  return next?.id ?? null;
}

/** The queue as listed: filtered by status and search, running tasks first, then pending, then needing review, then the rest. */
export function shownQueue(
  tasks: TaskView[],
  search: string,
  statusFilter: QueueFilterStatus | null,
  repoName: (id: string) => string,
): TaskView[] {
  return byStatusGroup(
    search.trim()
      ? filterByStatus(tasks, statusFilter).filter((t) =>
          matchesSearch(search, [
            t.title,
            t.message,
            t.id,
            t.status,
            t.currentAccount,
            t.pendingReply,
            ...[t.repo, ...t.extraRepos.map((x) => x.repo)].flatMap((r) => [r, repoName(r)]),
          ]),
        )
      : filterByStatus(tasks, statusFilter),
  );
}

/** The queue's chips: All, Pinned, then each status, with their counts. */
export function statusChips(total: number, counts: Record<QueueFilterStatus, number>): StatusChip[] {
  return [
    { key: null, label: "All", count: total },
    ...QUEUE_FILTER_STATUSES.map((s) => ({ key: s, label: STATUS_LABELS[s], count: counts[s] })),
  ];
}
