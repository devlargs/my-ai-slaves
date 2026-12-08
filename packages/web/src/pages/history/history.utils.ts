import { type ActivityEntry, type HistoryPage as HistoryPageData, TASK_MODES, type TaskMode } from "@my-ai-slaves/shared";
import { PAGE_SIZE } from "@/pages/history/history.types";

/**
 * How many items the first request asks for: as many as are already shown (rounded up to whole pages), so a
 * refresh (or coming back to the page) doesn't shrink the list back to the first page under the user.
 */
export function firstPageSize(shown: number): number {
  return Math.max(PAGE_SIZE, Math.ceil(shown / PAGE_SIZE) * PAGE_SIZE);
}

/** The cache key of the History list for a search. */
export function historyCacheKey(search: string): string {
  return search ? `history?q=${search}` : "history";
}

/** The next page appended to what's shown: items already there are skipped, the totals are the new page's. */
export function appendHistoryPage(prev: HistoryPageData | undefined, page: HistoryPageData): HistoryPageData {
  const have = new Set(prev?.items.map((h) => h.taskId));
  return {
    items: [...(prev?.items ?? []), ...page.items.filter((h) => !have.has(h.taskId))],
    total: page.total,
    nextOffset: page.nextOffset,
  };
}

/** Whether the task's activity recorded a session a reply can resume. */
export function resumesSession(entries: readonly ActivityEntry[] | undefined): boolean {
  return entries?.some((e) => e.data?.session !== undefined) ?? false;
}

/** The mode the task last ran in, from its activity ("auto" when none is recorded). */
export function lastTaskMode(entries: readonly ActivityEntry[] | undefined): TaskMode {
  const lastMode = [...(entries ?? [])].reverse().find((e) => typeof e.data?.mode === "string")?.data?.mode;
  return TASK_MODES.find((m) => m === lastMode) ?? "auto";
}
