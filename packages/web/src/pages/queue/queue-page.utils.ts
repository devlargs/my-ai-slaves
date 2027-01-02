import { matchesSearch, shownStatus, type TaskView } from "@my-ai-slaves/shared";
import type { FilterOption, RepoCount } from "@/components/filter-select";
import { statusTone } from "@/components/status.utils";
import {
  byLatest,
  byStatusGroup,
  filterByStatus,
  QUEUE_FILTER_STATUSES,
  type QueueFilterStatus,
  type QueueSort,
} from "@/lib/queue-order";
import { taskRepos } from "./queue-list.utils";
import { STATUS_LABELS } from "./queue-page.types";

/** The tasks the Queue page is about: all but the drafts kept in a repo's backlog. */
export const withoutBacklog = (tasks: TaskView[]): TaskView[] => tasks.filter((t) => !t.backlog);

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
 * The queue as listed: filtered by repo, status and search, then grouped (running, pending, needing review, answered,
 * the rest) or, sorted by latest, every status newest first.
 */
export function shownQueue(tasks: TaskView[], search: string, view: QueueView, repoName: (id: string) => string): TaskView[] {
  const latest = view.sort === "latest";
  const inRepos = view.repos.length === 0 ? tasks : tasks.filter((t) => taskRepos(t).some((r) => view.repos.includes(r)));
  const byStatus = filterByStatus(inRepos, latest ? [] : view.statuses);
  const found = search.trim()
    ? byStatus.filter((t) =>
        matchesSearch(search, [
          t.title,
          t.message,
          t.id,
          shownStatus(t),
          t.currentAccount,
          t.pendingReply,
          t.waitingReply?.message,
          ...taskRepos(t).flatMap((r) => [r, repoName(r)]),
        ]),
      )
    : byStatus;
  return latest ? byLatest(found) : byStatusGroup(found);
}

/** What the list says when tasks are queued but none is shown. */
export function noMatchText(search: string, view: QueueView): string {
  return search.trim() && !canClear(view) ? "No task matches your search." : "No task matches these filters.";
}

/** The Status dropdown's options: Pinned, then each status, with their counts and their badges' colours. */
export function statusOptions(counts: Record<QueueFilterStatus, number>): FilterOption<QueueFilterStatus>[] {
  return QUEUE_FILTER_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s], count: counts[s], tone: statusTone(s) }));
}

/** How many of the queue's tasks use each repo, as main or other repo. */
export function queueRepoCounts(tasks: TaskView[]): RepoCount[] {
  const counts = new Map<string, number>();
  for (const t of tasks) for (const id of new Set(taskRepos(t))) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count }));
}

/** What the row under the search box picks (nothing ticked = all); Latest and a status never both apply. */
export interface QueueView {
  statuses: QueueFilterStatus[];
  repos: string[];
  sort: QueueSort;
}

export const DEFAULT_QUEUE_VIEW: QueueView = { statuses: [], repos: [], sort: "grouped" };

/** Ticking statuses ends the Latest sort. */
export const pickStatuses = (view: QueueView, statuses: QueueFilterStatus[]): QueueView => ({ ...view, statuses, sort: "grouped" });

/** Latest on lists every status (Status goes back to All); off goes back to the grouped order. The repos stay. */
export const toggleLatest = (view: QueueView): QueueView => ({
  ...view,
  statuses: [],
  sort: view.sort === "latest" ? "grouped" : "latest",
});

/** Clear is offered while a status or repo is ticked or Latest is on. */
export const canClear = (view: QueueView): boolean =>
  view.statuses.length > 0 || view.repos.length > 0 || view.sort !== "grouped";
