import {
  formatLocalIso,
  type GithubIssuesFile,
  type PullRequestSummary,
  type Repo,
  type RepoPullRequests,
  type Task,
  type TaskSource,
} from "@my-ai-slaves/shared";
import { failureReason, runOn } from "../remote/machine";
import type { DataStores } from "../storage/data-stores";
import { conflict } from "./common";
import type { QueueService } from "./queue-service";
import type { RepoService } from "./repo-service";
import { hiddenHere } from "./visibility";

/** How often the open app asks the watcher whether a poll is due (index.ts); the interval itself is a setting. */
export const GITHUB_POLL_CHECK_MS = 30_000;

/** A manual check reads at most this many pages of 50 (5,000 open issues). */
const MAX_PAGES = 100;

interface IssueStatus {
  slug: string | null;
  lastPollAt: string | null;
  error: string | null;
}

interface GithubIssue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  created_at: string;
  pull_request?: unknown;
}

export interface GithubIssueWatcherDeps {
  stores: DataStores;
  repos: RepoService;
  queue: QueueService;
  /** The gh CLI to run (tests point it at a fake). Default: `gh`, or SLAVES_GH_BIN. */
  gh?: { command: string; args: string[] };
  now?: () => Date;
}

/** owner/name from a GitHub remote URL (ssh, ssh://, https); null for anything else. */
export function parseGithubSlug(url: string): string | null {
  const m = url
    .trim()
    .match(/^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/(?:[^@/]+@)?github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** The task message for an issue: the repo's template with {number} {title} {body} {url} filled in once. */
export function issueMessage(template: string, issue: Pick<GithubIssue, "number" | "title" | "body" | "html_url">): string {
  const values: Record<string, string> = {
    number: String(issue.number),
    title: issue.title,
    body: issue.body ?? "",
    url: issue.html_url,
  };
  return template.replace(/\{(number|title|body|url)\}/g, (_, key: string) => values[key] ?? "");
}

function defaultGh(): { command: string; args: string[] } {
  const bin = process.env.SLAVES_GH_BIN;
  if (!bin) return { command: "gh", args: [] };
  if (/\.(mjs|js)$/i.test(bin)) return { command: process.execPath, args: [bin] };
  return { command: bin, args: [] };
}

/** `gh api -i` output: status code, headers (lowercased names) and body. null = no HTTP status line. */
function parseHttp(stdout: string): { status: number; headers: Map<string, string>; body: string } | null {
  const lines = stdout.split(/\r?\n/);
  const statusMatch = lines[0]?.match(/^HTTP\/[\d.]+\s+(\d{3})/);
  if (!statusMatch) return null;
  const headers = new Map<string, string>();
  let i = 1;
  for (; i < lines.length; i++) {
    const line = lines[i] as string;
    if (line === "") break;
    const colon = line.indexOf(":");
    if (colon > 0) headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
  }
  return { status: Number(statusMatch[1]), headers, body: lines.slice(i + 1).join("\n") };
}

class GhError extends Error {}

/**
 * Turns new GitHub issues into queued tasks, only while the app runs and Settings' issue polling is on.
 * Uses the gh CLI's own login (no token stored) and ETags, so an unchanged list costs no rate limit.
 */
/** The Claude Code model every task queued from a GitHub issue runs on. */
export const ISSUE_TASK_MODEL = "opus";

export class GithubIssueWatcher {
  /** Another machine is the active one (cloud sync): no issue is polled or queued here meanwhile. */
  private paused: () => boolean = () => false;

  private readonly gh: { command: string; args: string[] };
  private readonly now: () => Date;
  private readonly statuses = new Map<string, IssueStatus>();
  private readonly inFlight = new Set<string>();
  private login: string | null = null;
  private lastPollAllAt: number | null = null;

  constructor(private readonly deps: GithubIssueWatcherDeps) {
    this.gh = deps.gh ?? defaultGh();
    this.now = deps.now ?? (() => new Date());
  }

  status(repoId: string): IssueStatus {
    return this.statuses.get(repoId) ?? { slug: null, lastPollAt: null, error: null };
  }

  pauseWhile(paused: () => boolean): void {
    this.paused = paused;
  }

  /** Polls when Settings' interval (githubIssuePollMinutes) has passed since the last poll. */
  async pollIfDue(): Promise<void> {
    if (this.paused()) return;
    const { githubIssuePolling, githubIssuePollMinutes } = await this.deps.stores.settings.read();
    if (!githubIssuePolling) return;
    const due = this.lastPollAllAt === null || this.now().getTime() - this.lastPollAllAt >= githubIssuePollMinutes * 60_000;
    if (due) await this.pollAll();
  }

  async pollAll(): Promise<void> {
    if (this.paused()) return;
    if (!(await this.deps.stores.settings.read()).githubIssuePolling) return;
    this.lastPollAllAt = this.now().getTime();
    const repos = (await this.deps.repos.list()).filter((r) => !hiddenHere(r) && r.githubIssues.mode !== "off" && !this.inFlight.has(r.id));
    await Promise.all(repos.map((r) => this.poll(r)));
  }

  /**
   * "Check for issues" on the Repos page: asks GitHub now (polling setting or not) and queues, one task per
   * issue, oldest first, every open issue matching the repo's rule (Off = any open issue), whether or not it
   * was queued before (finished, discarded, opened before import was turned on: you asked for them). Only an
   * issue that already has a task on the queue is skipped, so a second click queues nothing twice.
   */
  async checkNow(repo: Repo): Promise<IssueStatus & { queued: number }> {
    if (this.inFlight.has(repo.id)) throw conflict("Already checking this repo's issues.");
    this.inFlight.add(repo.id);
    const status = { ...this.status(repo.id) };
    let queued = 0;
    try {
      const slug = await this.slugOf(repo);
      status.slug = slug;
      queued = await this.importNew(repo, slug, true);
      status.error = null;
    } catch (error) {
      status.error = this.errorText(error);
    } finally {
      status.lastPollAt = formatLocalIso(this.now());
      this.statuses.set(repo.id, status);
      this.inFlight.delete(repo.id);
    }
    return { ...status, queued };
  }

  private async poll(repo: Repo): Promise<void> {
    this.inFlight.add(repo.id);
    const status = { ...this.status(repo.id) };
    try {
      const slug = await this.slugOf(repo);
      status.slug = slug;
      await this.importNew(repo, slug);
      status.error = null;
    } catch (error) {
      status.error = this.errorText(error);
    } finally {
      status.lastPollAt = formatLocalIso(this.now());
      this.statuses.set(repo.id, status);
      this.inFlight.delete(repo.id);
    }
  }

  private async slugOf(repo: Repo): Promise<string> {
    let url = "";
    try {
      url = (await runOn(repo.host, "git", ["remote", "get-url", "origin"], repo.path, { timeoutMs: 30_000 })).stdout;
    } catch {
      throw new GhError("Not a GitHub repo");
    }
    const slug = parseGithubSlug(url);
    if (!slug) throw new GhError("Not a GitHub repo");
    return slug;
  }

  /**
   * Queues the new matching issues; returns how many. `manual` = Check for issues: no ETag, no `since`, and
   * every open issue counts, not only ones never queued, except one already on the queue.
   */
  private async importNew(repo: Repo, slug: string, manual = false): Promise<number> {
    const rule = repo.githubIssues;
    const params = ["state=open", "per_page=50", "sort=created", "direction=desc"];
    if (rule.mode === "mine") params.push(`creator=${encodeURIComponent(await this.currentLogin())}`);
    else if (rule.mode === "assigned") params.push(`assignee=${encodeURIComponent(await this.currentLogin())}`);
    else if (rule.mode === "label") {
      if (!rule.label) throw new GhError("Pick a label for issue import");
      params.push(`labels=${encodeURIComponent(rule.label)}`);
    }
    const [owner, name] = slug.split("/") as [string, string];
    const query = `repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/issues?${params.join("&")}`;

    const saved = (await this.deps.stores.githubIssues.read()).repos[repo.id];
    const etag = !manual && saved && saved.query === query && saved.slug === slug ? saved.etag : null;
    const first = await this.listPage(query, etag);
    if (!first) return 0;
    const issues = [...first.issues];
    // A manual check reads every page; polling stays on the first (its ETag keeps an unchanged list free).
    if (manual) {
      let next = first.next;
      for (let page = 2; next && page <= MAX_PAGES; page++) {
        const res = await this.listPage(`${query}&page=${page}`, null);
        if (!res) break;
        issues.push(...res.issues);
        next = res.next;
      }
    }

    const since = manual ? Number.NEGATIVE_INFINITY : rule.since ? new Date(rule.since).getTime() : Number.POSITIVE_INFINITY;
    const imported = manual
      ? new Set(
          (await this.deps.queue.list())
            .filter((t) => t.source?.kind === "github-issue" && t.source.repo === slug)
            .map((t) => t.source?.number),
        )
      : new Set(saved?.imported ?? []);
    const fresh = issues
      .filter((i) => !i.pull_request && new Date(i.created_at).getTime() >= since && !imported.has(i.number))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    for (const issue of fresh) {
      const source: TaskSource = { kind: "github-issue", repo: slug, number: issue.number, url: issue.html_url };
      // Issue tasks always run on Opus, whatever the Settings model is.
      await this.deps.queue.create(
        { repo: repo.id, message: issueMessage(rule.template, issue), model: ISSUE_TASK_MODEL },
        { source },
      );
      // Saved right away, so a failure on the next one never queues this one twice.
      await this.deps.stores.githubIssues.update((file) => {
        const entry = entryOf(file, repo.id, slug);
        if (!entry.imported.includes(issue.number)) entry.imported.push(issue.number);
      });
    }
    // A manual check leaves the polling ETag alone: its list skips the `since` filter polling relies on.
    if (manual) return fresh.length;
    const nextEtag = first.etag;
    await this.deps.stores.githubIssues.update((file) => {
      const entry = entryOf(file, repo.id, slug);
      entry.etag = nextEtag;
      entry.slug = slug;
      entry.query = query;
    });
    return fresh.length;
  }

  /** One page of the issue list: its issues, ETag and whether a next page exists; null = 304 Not Modified. */
  private async listPage(query: string, etag: string | null): Promise<{ issues: GithubIssue[]; etag: string | null; next: boolean } | null> {
    const args = ["api", "-i", ...(etag ? ["-H", `If-None-Match: ${etag}`] : []), query];
    const { stdout, stderr } = await runOn(null, this.gh.command, [...this.gh.args, ...args], null, {
      timeoutMs: 60_000,
      okExitCodes: [1],
    });
    const res = parseHttp(stdout);
    if (!res) throw new GhError(stderr.trim() || "gh api failed");
    if (res.status === 304) return null;
    if (res.status === 401) throw new GhError("Log in with gh auth login.");
    if (res.status !== 200) throw new GhError(`GitHub answered ${res.status}: ${messageOf(res.body)}`);
    return {
      issues: JSON.parse(res.body) as GithubIssue[],
      etag: res.headers.get("etag") ?? null,
      next: /rel="next"/.test(res.headers.get("link") ?? ""),
    };
  }

  private async currentLogin(): Promise<string> {
    if (this.login) return this.login;
    const { stdout } = await runOn(null, this.gh.command, [...this.gh.args, "api", "user", "--jq", ".login"], null, { timeoutMs: 30_000 });
    const login = stdout.trim();
    if (!login) throw new GhError("Log in with gh auth login.");
    this.login = login;
    return login;
  }

  /**
   * The repo's open pull requests, for the commit graph's Pull Requests section. Read-only, only when the
   * graph asks (no polling), through the gh CLI's own login on this machine (a remote repo's origin decides
   * which GitHub repo).
   */
  async pullRequests(repo: Repo): Promise<RepoPullRequests> {
    let slug: string | null = null;
    try {
      slug = await this.slugOf(repo);
      const fields = "number,title,author,headRefName,baseRefName,isCrossRepository,headRepositoryOwner,isDraft,reviewDecision,url,updatedAt";
      const args = ["pr", "list", "--repo", slug, "--state", "open", "--limit", "100", "--json", fields];
      const { stdout } = await runOn(null, this.gh.command, [...this.gh.args, ...args], null, { timeoutMs: 60_000 });
      const raw = JSON.parse(stdout || "[]") as GhPullRequest[];
      const pulls = raw.map(toPullRequest).sort((a, b) => b.number - a.number);
      return { slug, pulls, error: null };
    } catch (error) {
      return { slug, pulls: [], error: this.errorText(error) };
    }
  }

  private errorText(error: unknown): string {
    if (error instanceof GhError) return error.message;
    const reason = failureReason(error);
    if (/ENOENT/.test(reason)) return "GitHub CLI not found. Install it and run gh auth login.";
    if (/gh auth login|HTTP 401|Bad credentials/i.test(reason)) return "Log in with gh auth login.";
    return reason;
  }

  /** After Mark finished: comment on and close the issue the task came from, when the repo asks for it. */
  async closeIssueOnFinish(task: Task): Promise<void> {
    const source = task.source;
    if (!source) return;
    const repo = (await this.deps.repos.list()).find((r) => r.id === task.repo);
    if (!repo?.githubIssues.closeOnFinish) return;
    try {
      const path = `repos/${source.repo}/issues/${source.number}`;
      const gh = (args: string[]) => runOn(null, this.gh.command, [...this.gh.args, ...args], null, { timeoutMs: 60_000 });
      const state = (await gh(["api", path, "--jq", ".state"])).stdout.trim();
      if (state !== "open") return;
      let head: string | null = null;
      try {
        head = (await runOn(repo.host, "git", ["rev-parse", "HEAD"], repo.path, { timeoutMs: 30_000 })).stdout.trim() || null;
      } catch {
        head = null;
      }
      const body = head && head !== task.checkout?.commit ? `Done in ${head.slice(0, 7)}.` : "Done.";
      await gh(["api", "-X", "POST", `${path}/comments`, "-f", `body=${body}`]);
      await gh(["api", "-X", "PATCH", path, "-f", "state=closed", "-f", "state_reason=completed"]);
    } catch (error) {
      console.error(`Couldn't close ${source.repo}#${source.number}: ${failureReason(error)}`);
    }
  }
}

interface GhPullRequest {
  number: number;
  title: string;
  author?: { login?: string } | null;
  headRefName: string;
  baseRefName: string;
  isCrossRepository?: boolean;
  headRepositoryOwner?: { login?: string } | null;
  isDraft?: boolean;
  reviewDecision?: string | null;
  url: string;
  updatedAt: string;
}

function toPullRequest(pr: GhPullRequest): PullRequestSummary {
  return {
    number: pr.number,
    title: pr.title,
    author: pr.author?.login ?? "",
    head: pr.headRefName,
    base: pr.baseRefName,
    fork: pr.isCrossRepository === true,
    headOwner: pr.headRepositoryOwner?.login ?? null,
    draft: pr.isDraft === true,
    review: pr.reviewDecision || null,
    url: pr.url,
    updatedAt: pr.updatedAt,
  };
}

function entryOf(file: GithubIssuesFile, repoId: string, slug: string): GithubIssuesFile["repos"][string] {
  let entry = file.repos[repoId];
  if (!entry) {
    entry = { imported: [], etag: null, slug, query: null };
    file.repos[repoId] = entry;
  }
  return entry;
}

function messageOf(body: string): string {
  try {
    const parsed = JSON.parse(body) as { message?: unknown };
    if (typeof parsed.message === "string") return parsed.message;
  } catch {
    // not JSON
  }
  return body.trim().slice(0, 200) || "no details";
}
