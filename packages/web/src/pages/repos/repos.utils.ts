import type {
  Account,
  Committer,
  GithubIssueCheck,
  GithubIssueStatus,
  ProviderId,
  RemoteHost,
  Repo,
  RepoView,
  TaskView,
} from "@my-ai-slaves/shared";
import { promptCount } from "@/pages/queue/drafts";
import { LABEL_SUFFIX, type LabelCount, NO_LABEL, REMOTE_PROVIDERS, type RepoLock } from "./repos.types";

/** Repos by name, case-insensitive and with numbers in order ("repo-2" before "repo-10"). */
export function sortRepos<T extends Repo>(repos: T[]): T[] {
  return [...repos].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
}

/** Every label in use (first spelling wins, case-insensitive), with how many repos have it. */
export function collectLabels(repos: Repo[]): LabelCount[] {
  const byKey = new Map<string, LabelCount>();
  for (const repo of repos) {
    for (const label of repo.labels) {
      const entry = byKey.get(label.toLowerCase());
      if (entry) entry.count++;
      else byKey.set(label.toLowerCase(), { label, count: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true }));
}

/**
 * The saved label filter as it applies now: `NO_LABEL`, the label in use spelled as the repos spell it,
 * or null (show all) when nothing is saved or no repo has that label any more.
 */
export function resolveLabelFilter(filter: string | null, labels: LabelCount[]): string | null {
  return filter === NO_LABEL
    ? NO_LABEL
    : (labels.find((l) => l.label.toLowerCase() === filter?.toLowerCase())?.label ?? null);
}

/** The repos a resolved label filter shows. */
export function filterReposByLabel<T extends Repo>(repos: T[], activeFilter: string | null): T[] {
  return repos.filter((r) =>
    activeFilter === null
      ? true
      : activeFilter === NO_LABEL
        ? r.labels.length === 0
        : r.labels.some((l) => l.toLowerCase() === activeFilter.toLowerCase()),
  );
}

/** The repo id in a "#/repos?repo=<id>" hash, if any. */
export function repoIdFromHash(hash: string): string | null {
  return new URLSearchParams(hash.split("?")[1] ?? "").get("repo");
}

/** Whether a repo is out of reach or has no folder here, and so has its settings locked. */
export function repoLock(repo: RepoView): RepoLock {
  const unreachable = repo.availability.state === "unreachable";
  const pathMissing = !repo.host && (repo.needsPath || repo.availability.state === "path-missing");
  return { unreachable, pathMissing, locked: unreachable || pathMissing };
}

/** The last part of the repo's path (either separator), or its id for an empty path. */
export function folderNameOf(repo: Pick<Repo, "path" | "id">): string {
  return repo.path.split(/[\\/]/).filter(Boolean).pop() ?? repo.id;
}

/** A label as typed, trimmed and with its runs of whitespace made one space. */
export function normalizeLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** Whether the labels already have this one (case-insensitive). */
export function hasLabel(labels: string[], label: string): boolean {
  return labels.some((l) => l.toLowerCase() === label.toLowerCase());
}

/** How an SSH host shows in the host picker: "box (box.example.com)", or just "box". */
export function hostOptionLabel(h: RemoteHost): string {
  return h.hostname && h.hostname !== h.host ? `${h.host} (${h.hostname})` : h.host;
}

/** "Work · Name <email>", or just "Name <email>" when the committer has no label. */
export function committerText(c: Committer): string {
  const identity = `${c.name} <${c.email}>`;
  return c.label ? `${c.label} · ${identity}` : identity;
}

/** The repo's committer if it still exists; a deleted one falls back to the default, same as the server does. */
export function pickedCommitter(committers: Committer[], committerId: string | null | undefined, fallback: string): string {
  return committers.some((c) => c.id === committerId) ? (committerId as string) : fallback;
}

export function minutesAgo(at: string, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(at).getTime()) / 60_000));
  return minutes === 0 ? "just now" : `${minutes} min ago`;
}

/** What a "Check for issues" click did: "Queued 3 issues", "No issues to queue", or null on an error. */
export function issueCheckText(result: GithubIssueCheck): string | null {
  return result.error
    ? null
    : result.queued === 0
      ? "No issues to queue"
      : `Queued ${result.queued} issue${result.queued === 1 ? "" : "s"}`;
}

/** The line under the GitHub issues editor. */
export function issueStatusText(
  status: GithubIssueStatus | undefined,
  checked: string | null,
  now: number = Date.now(),
): string | null {
  return !status
    ? null
    : status.error
      ? status.error
      : checked && status.slug
        ? `${status.slug} · ${checked}`
        : !status.polling
          ? "Issue polling is off in Settings"
          : status.slug && status.lastPollAt
            ? `${status.slug} · checked ${minutesAgo(status.lastPollAt, now)}`
            : null;
}

/** The CLIs that have no account on the host yet. */
export function missingProviders(onHost: Pick<Account, "provider">[]): ProviderId[] {
  return REMOTE_PROVIDERS.filter((p) => !onHost.some((a) => a.provider === p));
}

/** A free label for a new account on a remote host: `box-claude`, then `box-claude-2`, … */
export function remoteAccountLabel(host: string, provider: ProviderId, accounts: Pick<Account, "id">[]): string {
  const base = `${host.split(".")[0]?.toLowerCase().replace(/[^a-z0-9_-]/g, "-") || "remote"}-${LABEL_SUFFIX[provider]}`;
  let label = base;
  for (let n = 2; accounts.some((a) => a.id === label); n++) label = `${base}-${n}`;
  return label;
}

/** A thrown value as text to show under a field. */
export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** An example folder path for the placeholder, in this computer's style. */
export function examplePath(machine: string): string {
  return machine === "PC" ? "C:\\Users\\you\\code\\my-repo" : "/Users/you/code/my-repo";
}

/** The backlog items this repo keeps (those it's the main repo of), in queue order. */
export const backlogOf = (tasks: TaskView[], repoId: string): TaskView[] =>
  tasks.filter((t) => t.backlog && t.repo === repoId);

/** What a backlog item carries besides its message: "2 prompts", "1 file". */
export function backlogContents(task: TaskView): string[] {
  const count = (n: number, what: string) => (n === 0 ? [] : [`${n} ${what}${n === 1 ? "" : "s"}`]);
  return [...count(promptCount(task), "prompt"), ...count(task.attachments.length, "file")];
}
