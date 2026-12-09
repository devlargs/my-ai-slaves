import { matchesSearch, type TaskView } from "@my-ai-slaves/shared";
import {
  byLatest,
  byStatusGroup,
  filterByStatus,
  QUEUE_FILTER_STATUSES,
  type QueueFilterStatus,
  type QueueSort,
} from "@/lib/queue-order";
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

/**
 * The queue as listed: filtered by search, then either by status and grouped (running, pending, needing review,
 * the rest) or, sorted by latest, every status newest first (the status filter is ignored).
 */
export function shownQueue(
  tasks: TaskView[],
  search: string,
  statusFilter: QueueFilterStatus | null,
  repoName: (id: string) => string,
  sort: QueueSort = "grouped",
): TaskView[] {
  const latest = sort === "latest";
  const byStatus = filterByStatus(tasks, latest ? null : statusFilter);
  const found = search.trim()
    ? byStatus.filter((t) =>
        matchesSearch(search, [
          t.title,
          t.message,
          t.id,
          t.status,
          t.currentAccount,
          t.pendingReply,
          t.waitingReply?.message,
          ...[t.repo, ...t.extraRepos.map((x) => x.repo)].flatMap((r) => [r, repoName(r)]),
        ]),
      )
    : byStatus;
  return latest ? byLatest(found) : byStatusGroup(found);
}

/** The queue's chips: All, Pinned, then each status, with their counts. */
export function statusChips(total: number, counts: Record<QueueFilterStatus, number>): StatusChip[] {
  return [
    { key: null, label: "All", count: total },
    ...QUEUE_FILTER_STATUSES.map((s) => ({ key: s, label: STATUS_LABELS[s], count: counts[s] })),
  ];
}

/** What the chip row picks: one status (null = All) and the sort; Latest and a status chip never both apply. */
export interface QueueView {
  status: QueueFilterStatus | null;
  sort: QueueSort;
}

export const DEFAULT_QUEUE_VIEW: QueueView = { status: null, sort: "grouped" };

/** Picking a status chip (null = All) ends the Latest sort. */
export const pickStatus = (status: QueueFilterStatus | null): QueueView => ({ status, sort: "grouped" });

/** Latest on lists every status (the chips go back to All); off goes back to the grouped order. */
export const toggleLatest = (view: QueueView): QueueView =>
  view.sort === "latest" ? DEFAULT_QUEUE_VIEW : { status: null, sort: "latest" };

/** Clear is offered while a status chip other than All is picked or Latest is on. */
export const canClear = (view: QueueView): boolean => view.status !== null || view.sort !== "grouped";
