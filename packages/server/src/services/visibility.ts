import { type ActivityEntry, type HistoryItem, type PlatformKey, platformKey, type Repo, type Task, type UsageRecord, type Visibility } from "@my-ai-slaves/shared";
import type { TaskSummary } from "../storage/activity-log";
import type { DataStores } from "../storage/data-stores";

/**
 * What Settings → Security hides. A hidden repo or subscription is left out of everything the app
 * shows (lists, pickers, tasks, history, usage); only the Security pane lists them.
 * Hidden subscriptions are also skipped by every account chain, and a hidden repo's queued tasks wait.
 * Nothing is logged out or deleted.
 */
export interface Hidden {
  repos: ReadonlySet<string>;
  accounts: ReadonlySet<string>;
}

/** This computer's kind of platform (what "Hide on Mac / Windows" is matched against). */
export const PLATFORM_HERE: PlatformKey = platformKey(process.platform);

/** Whether a repo is hidden on this computer: hidden everywhere, or on this kind of computer ("Hide on Mac / Windows"). */
export function hiddenHere(repo: Pick<Repo, "hidden" | "hiddenOn">, here: PlatformKey = PLATFORM_HERE): boolean {
  return repo.hidden || (repo.hiddenOn?.includes(here) ?? false);
}

export async function readHidden(stores: DataStores): Promise<Hidden> {
  const [{ repos }, { accounts }] = await Promise.all([stores.repos.read(), stores.accounts.read()]);
  return {
    repos: new Set(repos.filter((r) => hiddenHere(r)).map((r) => r.id)),
    accounts: new Set(accounts.filter((a) => a.hidden).map((a) => a.id)),
  };
}

export async function readVisibility(stores: DataStores): Promise<Visibility> {
  const [{ repos }, { accounts }] = await Promise.all([stores.repos.read(), stores.accounts.read()]);
  return {
    repos: repos.map((r) => ({
      id: r.id,
      name: r.name,
      host: r.host ?? null,
      hidden: r.hidden,
      hiddenOn: r.hiddenOn ?? [],
      hiddenHere: hiddenHere(r),
    })),
    accounts: accounts.map((a) => ({ id: a.id, provider: a.provider, host: a.host ?? null, hidden: a.hidden })),
  };
}

/** The first hidden repo a task touches (its main repo or one of its other repos), if any. */
export function hiddenRepoOf(task: Pick<Task, "repo" | "extraRepos">, hidden: Hidden): string | null {
  if (hidden.repos.size === 0) return null;
  return [task.repo, ...task.extraRepos.map((x) => x.repo)].find((id) => hidden.repos.has(id)) ?? null;
}

/** A task as the app may show it: the name of a hidden subscription it used is blanked. */
export function shownTask<T extends Pick<Task, "currentAccount" | "accountOverride" | "session">>(task: T, hidden: Hidden): T {
  if (hidden.accounts.size === 0) return task;
  const gone = (id: string | null | undefined) => !!id && hidden.accounts.has(id);
  if (!gone(task.currentAccount) && !gone(task.accountOverride) && !gone(task.session?.account)) return task;
  return {
    ...task,
    currentAccount: gone(task.currentAccount) ? null : task.currentAccount,
    accountOverride: gone(task.accountOverride) ? null : task.accountOverride,
    session: task.session && gone(task.session.account) ? { ...task.session, account: "" } : task.session,
  };
}

/**
 * Whether a task's activity puts it on a hidden repo: an entry's repo, or one of the other repos it
 * was queued with (`queued` data's `extraRepos`). Such a task is answered like one that doesn't exist.
 */
export function activityOnHiddenRepo(entries: readonly ActivityEntry[], hidden: Hidden): boolean {
  if (hidden.repos.size === 0) return false;
  return entries.some((e) => {
    if (hidden.repos.has(e.repo)) return true;
    const extras = e.data?.extraRepos;
    return Array.isArray(extras) && extras.some((x) => hidden.repos.has(String((x as { repo?: unknown })?.repo ?? "")));
  });
}

const HIDDEN_ACCOUNT = "a hidden subscription";
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A task's activity as the app may show it: a hidden subscription's id is blanked (`account: null`,
 * "" wherever data holds it) and written as "a hidden subscription" in the text.
 */
export function shownActivity(entries: ActivityEntry[], hidden: Hidden): ActivityEntry[] {
  if (hidden.accounts.size === 0) return entries;
  const ids = [...hidden.accounts].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern = new RegExp(`(?<![\\w-])(?:${ids.join("|")})(?![\\w-])`, "g");
  const names = (text: string) => text.replace(pattern, HIDDEN_ACCOUNT);
  const scrub = (value: unknown): unknown => {
    if (typeof value === "string") return hidden.accounts.has(value) ? "" : value;
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v)]));
    return value;
  };
  return entries.map((e) => {
    return {
      ...e,
      account: e.account !== null && hidden.accounts.has(e.account) ? null : e.account,
      detail: names(e.detail),
      ...(e.data !== undefined ? { data: scrub(e.data) as Record<string, unknown> } : {}),
    };
  });
}

/**
 * The tasks whose other repos (not their main one) include a hidden repo: from the queue's tasks and
 * from the `extraRepos` each task was queued with (its activity log's first "queued" entry).
 */
export function tasksOnHiddenExtraRepos(
  summaries: Iterable<Pick<TaskSummary, "taskId" | "queued">>,
  tasks: Iterable<Pick<Task, "id" | "repo" | "extraRepos">>,
  hidden: Hidden,
): Set<string> {
  const ids = new Set<string>();
  if (hidden.repos.size === 0) return ids;
  for (const task of tasks) if (hiddenRepoOf(task, hidden)) ids.add(task.id);
  for (const s of summaries) {
    const extras = s.queued?.extraRepos;
    if (Array.isArray(extras) && extras.some((x) => hidden.repos.has(String((x as { repo?: unknown })?.repo ?? "")))) ids.add(s.taskId);
  }
  return ids;
}

/** History as the app may show it: no task on a hidden repo (main or other), hidden subscriptions unnamed. */
export function shownHistory(items: HistoryItem[], hidden: Hidden, onHiddenExtraRepos: ReadonlySet<string> = new Set()): HistoryItem[] {
  if (hidden.repos.size === 0 && hidden.accounts.size === 0) return items;
  return items
    .filter((item) => !hidden.repos.has(item.repo) && !onHiddenExtraRepos.has(item.taskId))
    .map((item) => (item.lastAccount && hidden.accounts.has(item.lastAccount) ? { ...item, lastAccount: null } : item));
}

/**
 * The runs Statistics counts: none from a task on a hidden repo (main or other) or a hidden subscription, and none from a subscription
 * that was deleted (`accounts` = the ids that still exist). The activity log keeps them all.
 */
export function shownUsage(
  records: UsageRecord[],
  hidden: Hidden,
  accounts: ReadonlySet<string>,
  onHiddenExtraRepos: ReadonlySet<string> = new Set(),
): UsageRecord[] {
  return records.filter(
    (r) => accounts.has(r.account) && !hidden.repos.has(r.repo) && !hidden.accounts.has(r.account) && !onHiddenExtraRepos.has(r.taskId),
  );
}

/**
 * Reorder only the listed items: they take the places they already hold between them, in the new
 * order. Items not listed (hidden ones the page never saw) stay exactly where they are.
 */
export function reorderWithin<T>(items: T[], ids: string[], idOf: (item: T) => string, movable: (item: T) => boolean = () => true): T[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const moves = (item: T) => movable(item) && rank.has(idOf(item));
  const sorted = items.filter(moves).sort((a, b) => (rank.get(idOf(a)) as number) - (rank.get(idOf(b)) as number));
  let i = 0;
  return items.map((item) => (moves(item) ? (sorted[i++] as T) : item));
}

/**
 * A repo's chain as the page edited it (hidden subscriptions never reach the page), merged back
 * with the hidden ones it had: each keeps its place.
 */
export function mergeChain(stored: string[], shown: string[], hiddenAccounts: ReadonlySet<string>): string[] {
  const rest = [...new Set(shown)];
  const merged: string[] = [];
  for (const id of stored) {
    if (hiddenAccounts.has(id)) merged.push(id);
    else if (rest.length > 0) merged.push(rest.shift() as string);
  }
  return [...new Set([...merged, ...rest])];
}
