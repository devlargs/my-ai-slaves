import { execFileSync } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_ISSUE_TEMPLATE, RepoGithubIssues, type Task } from "@my-ai-slaves/shared";
import { createAdapters } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import { nullBroadcaster } from "../src/services/common";
import { GithubIssueWatcher, issueMessage, parseGithubSlug } from "../src/services/github-issues";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { QueueService } from "../src/services/queue-service";
import { RepoGit } from "../src/services/repo-git";
import { RepoService } from "../src/services/repo-service";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const FAKE_CLAUDE = fakeCli("fake-claude");
const FAKE_GH = resolve(fileURLToPath(new URL("./fixtures/fake-gh.mjs", import.meta.url)));
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

/** Import was turned on at this moment: issues opened before it are never imported. */
const NOW = new Date("2026-11-20T00:00:00Z");

interface Script {
  login?: string;
  issues?: unknown[];
  etag?: string;
  state?: string;
  status?: number;
  pulls?: unknown[];
}

const issue = (number: number, createdAt: string, extra: Record<string, unknown> = {}) => ({
  number,
  title: `Issue ${number}`,
  body: `Body of ${number}`,
  html_url: `https://github.com/o/n/issues/${number}`,
  created_at: createdAt,
  ...extra,
});

async function setup(opts: { gh?: string } = {}) {
  await chmod(FAKE_CLAUDE, 0o755);
  const dir = await tempDir();
  const repoPath = join(dir, "my-repo");
  await mkdir(repoPath);
  sh(repoPath, "init", "-q", "-b", "main");
  sh(repoPath, "config", "user.email", "test@example.com");
  sh(repoPath, "config", "user.name", "Test");
  await writeFile(join(repoPath, "README.md"), "hello\n");
  sh(repoPath, "add", ".");
  sh(repoPath, "commit", "-q", "-m", "init");
  sh(repoPath, "remote", "add", "origin", "git@github.com:o/n.git");

  const ghLog = join(dir, "gh.ndjson");
  const scriptFile = join(dir, "gh-script.json");
  process.env.FAKE_GH_LOG = ghLog;
  process.env.FAKE_GH_SCRIPT = scriptFile;
  process.env.FAKE_PROMPT_LOG = join(dir, "received.ndjson");
  const script = (s: Script) => writeFile(scriptFile, JSON.stringify(s));
  const ghCalls = async (): Promise<string[][]> =>
    (await readFile(ghLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));

  const clock = { now: NOW };
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger() });
  await stores.settings.update((s) => {
    s.providers["claude-code"].binary = FAKE_CLAUDE;
    s.githubIssuePolling = true;
  });
  const adapters = createAdapters();
  const accounts = new AccountService(stores, adapters, nullBroadcaster);
  await accounts.create("work-claude", "claude-code");
  const repos = new RepoService(stores, () => NOW);
  const repo = await repos.register(repoPath);
  await repos.update(repo.id, { accountChain: ["work-claude"] });
  const queue = new QueueService({
    stores,
    accounts,
    repos,
    git: new RepoGit(),
    assembler: new PromptAssembler({ globalBasePrompt: async () => "" }),
    adapters,
    broadcaster: nullBroadcaster,
    attachments: new AttachmentStore(stores.paths.attachmentsDir),
    prompts: new PromptLibrary(stores),
  });
  await queue.init();
  const issues = new GithubIssueWatcher({
    stores,
    repos,
    queue,
    gh: { command: opts.gh ?? process.execPath, args: opts.gh ? [] : [FAKE_GH] },
    now: () => clock.now,
  });
  queue.onTaskFinished((t) => issues.closeIssueOnFinish(t));
  return { stores, repos, queue, repo, issues, script, ghCalls, repoPath, clock };
}

const listCalls = (calls: string[][]) => calls.filter((c) => c[0] === "api" && c[1] === "-i");
const queryOf = (call: string[]) => call[call.length - 1] as string;

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, timeoutMs = 10000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value as T;
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe("parseGithubSlug", () => {
  it("reads ssh, ssh:// and https remotes", () => {
    expect(parseGithubSlug("git@github.com:o/n.git\n")).toBe("o/n");
    expect(parseGithubSlug("git@github.com:o/n")).toBe("o/n");
    expect(parseGithubSlug("ssh://git@github.com/o/n.git")).toBe("o/n");
    expect(parseGithubSlug("https://github.com/o/n.git")).toBe("o/n");
    expect(parseGithubSlug("https://github.com/o/my.repo")).toBe("o/my.repo");
    expect(parseGithubSlug("https://gitlab.com/o/n.git")).toBeNull();
  });
});

describe("issueMessage", () => {
  it("moves repos still on the previous default template to the current one", () => {
    const previous = '#{number} {title}\n\n{body}\n\n{url}\n\nWhen you commit this, end the commit message with "fixes #{number}".';
    expect(RepoGithubIssues.parse({ template: previous }).template).toBe(DEFAULT_ISSUE_TEMPLATE);
    expect(RepoGithubIssues.parse({ template: "custom" }).template).toBe("custom");
  });

  it("fills the template once (values containing placeholders stay as they are)", () => {
    const msg = issueMessage(DEFAULT_ISSUE_TEMPLATE, { number: 7, title: "Fix {url}", body: null, html_url: "U" });
    expect(msg).toBe(
      '#7 Fix {url}\n\n\n\nU\n\nWhen you commit this, end the commit message with "fixes #7".\n\n' +
        "If this issue is already fixed in the code and you're 90–100% confident, just comment on the issue and close it.",
    );
  });
});

describe("GithubIssueWatcher", () => {
  it("does nothing while issue polling is off in Settings", async () => {
    const { stores, repos, repo, issues, ghCalls } = await setup();
    await repos.update(repo.id, { githubIssues: { mode: "any" } });
    await stores.settings.update((s) => {
      s.githubIssuePolling = false;
    });
    await issues.pollAll();
    expect(await ghCalls()).toEqual([]);
  });

  it("does nothing for repos with import off", async () => {
    const { issues, ghCalls } = await setup();
    await issues.pollAll();
    expect(await ghCalls()).toEqual([]);
  });

  it("asks for each mode's issues", async () => {
    const { repos, repo, issues, script, ghCalls } = await setup();
    await script({ login: "me", issues: [] });
    const base = "repos/o/n/issues?state=open&per_page=50&sort=created&direction=desc";
    const expected: Array<[Parameters<RepoService["update"]>[1]["githubIssues"], string]> = [
      [{ mode: "any" }, base],
      [{ mode: "mine" }, `${base}&creator=me`],
      [{ mode: "assigned" }, `${base}&assignee=me`],
      [{ mode: "label", label: "ai task" }, `${base}&labels=ai%20task`],
    ];
    for (const [rule, query] of expected) {
      await repos.update(repo.id, { githubIssues: rule });
      await issues.pollAll();
      expect(queryOf(listCalls(await ghCalls()).at(-1) as string[])).toBe(query);
    }
    // The login is asked once and cached.
    expect((await ghCalls()).filter((c) => c.includes("user")).length).toBe(1);
  });

  it("refuses label mode without a label", async () => {
    const { repos, repo } = await setup();
    await expect(repos.update(repo.id, { githubIssues: { mode: "label", label: "  " } })).rejects.toThrow("Pick a label");
  });

  it("queues new issues oldest first with the template, skipping PRs, older issues and ones already queued", async () => {
    const { stores, repos, repo, issues, queue, script, ghCalls } = await setup();
    await repos.update(repo.id, { githubIssues: { mode: "any", template: "#{number}: {title}\n{body}\n{url}" } });
    expect((await repos.get(repo.id)).githubIssues.since).toMatch(/^2026-11-20T/);
    await script({
      etag: 'W/"one"',
      issues: [
        issue(4, "2026-11-22T00:00:00Z"),
        issue(3, "2026-11-21T00:00:00Z", { pull_request: { url: "x" } }),
        issue(2, "2026-11-21T00:00:00Z", { body: null }),
        issue(1, "2026-11-19T00:00:00Z"),
      ],
    });
    await issues.pollAll();
    let tasks = await queue.list();
    expect(tasks.map((t) => t.message)).toEqual([
      "#2: Issue 2\n\nhttps://github.com/o/n/issues/2",
      "#4: Issue 4\nBody of 4\nhttps://github.com/o/n/issues/4",
    ]);
    expect(tasks[0]?.source).toEqual({ kind: "github-issue", repo: "o/n", number: 2, url: "https://github.com/o/n/issues/2" });
    expect(tasks.map((t) => t.model)).toEqual(["opus", "opus"]);
    expect((await stores.githubIssues.read()).repos[repo.id]).toMatchObject({ imported: [2, 4], etag: 'W/"one"', slug: "o/n" });
    expect(issues.status(repo.id)).toMatchObject({ slug: "o/n", error: null, lastPollAt: expect.any(String) });

    // Same ETag → 304: nothing new.
    await issues.pollAll();
    expect(listCalls(await ghCalls()).at(-1)).toContain('If-None-Match: W/"one"');
    expect((await queue.list()).length).toBe(2);

    // A new ETag with the same issues: nothing queued twice.
    await script({ etag: 'W/"two"', issues: [issue(4, "2026-11-22T00:00:00Z"), issue(2, "2026-11-21T00:00:00Z")] });
    await issues.pollAll();
    tasks = await queue.list();
    expect(tasks.length).toBe(2);
  });

  it("Check for issues queues every open matching issue now, older and already queued ones too, never twice on the queue", async () => {
    const { stores, repo, issues, queue, script, ghCalls } = await setup();
    // Polling off and import Off: a manual check still asks (Off = any open issue).
    await stores.settings.update((s) => {
      s.githubIssuePolling = false;
    });
    await script({
      etag: 'W/"one"',
      issues: [
        issue(5, "2026-11-22T00:00:00Z"),
        issue(4, "2026-11-21T00:00:00Z", { pull_request: { url: "x" } }),
        issue(1, "2026-01-01T00:00:00Z"),
      ],
    });
    const result = await issues.checkNow(repo);
    expect(result).toMatchObject({ queued: 2, slug: "o/n", error: null });
    const call = listCalls(await ghCalls()).at(-1) as string[];
    expect(call.some((a) => a.startsWith("If-None-Match"))).toBe(false);
    expect(queryOf(call)).toBe("repos/o/n/issues?state=open&per_page=50&sort=created&direction=desc");
    expect((await queue.list()).map((t) => t.source?.number)).toEqual([1, 5]);
    // The polling ETag is left alone.
    expect((await stores.githubIssues.read()).repos[repo.id]).toMatchObject({ imported: [1, 5], etag: null });

    expect(await issues.checkNow(repo)).toMatchObject({ queued: 0, error: null });
    expect((await queue.list()).length).toBe(2);

    // Once a task leaves the queue, Check for issues queues its issue again, even though it was imported before.
    const first = (await queue.list()).find((t) => t.source?.number === 1);
    await queue.discard(first?.id as string);
    expect(await issues.checkNow(repo)).toMatchObject({ queued: 1, error: null });
    expect((await queue.list()).map((t) => t.source?.number).sort()).toEqual([1, 5]);
  });

  it("Check for issues reads every page of the list, oldest first; polling reads only the first", async () => {
    const { repos, repo, issues, queue, script, ghCalls } = await setup();
    const day = (n: number) => new Date(Date.UTC(2026, 10, 21) + n * 3_600_000).toISOString();
    // 120 open issues, newest first as GitHub sends them: three pages of 50.
    await script({ issues: Array.from({ length: 120 }, (_, i) => issue(120 - i, day(120 - i))) });
    expect(await issues.checkNow(repo)).toMatchObject({ queued: 120, error: null });
    const pages = listCalls(await ghCalls()).map(queryOf);
    const base = "repos/o/n/issues?state=open&per_page=50&sort=created&direction=desc";
    expect(pages).toEqual([base, `${base}&page=2`, `${base}&page=3`]);
    expect((await queue.list()).map((t) => t.source?.number)).toEqual(Array.from({ length: 120 }, (_, i) => i + 1));

    await repos.update(repo.id, { githubIssues: { mode: "any" } });
    await issues.pollAll();
    expect(listCalls(await ghCalls()).slice(3).map(queryOf)).toEqual([base]);
  }, 60_000); // queues 120 tasks: well past the default timeout on a busy Intel CI runner

  it("refuses a second Check for issues while one runs with a 409", async () => {
    const { repo, issues, script } = await setup();
    await script({ issues: [issue(1, "2026-11-22T00:00:00Z")] });
    const first = issues.checkNow(repo);
    await expect(issues.checkNow(repo)).rejects.toMatchObject({ status: 409, message: "Already checking this repo's issues." });
    expect(await first).toMatchObject({ queued: 1, error: null });
  });

  it("polls again only once Settings' interval has passed", async () => {
    const { stores, repos, repo, issues, script, ghCalls, clock } = await setup();
    await script({ etag: 'W/"one"', issues: [] });
    await repos.update(repo.id, { githubIssues: { mode: "any" } });
    await stores.settings.update((s) => {
      s.githubIssuePollMinutes = 5;
    });
    await issues.pollIfDue(); // never polled yet → due
    const first = listCalls(await ghCalls()).length;
    expect(first).toBe(1);

    clock.now = new Date(NOW.getTime() + 4 * 60_000);
    await issues.pollIfDue();
    expect(listCalls(await ghCalls()).length).toBe(first);

    clock.now = new Date(NOW.getTime() + 5 * 60_000);
    await issues.pollIfDue();
    expect(listCalls(await ghCalls()).length).toBe(first + 1);

    // A shorter interval applies at the next check, no restart needed.
    await stores.settings.update((s) => {
      s.githubIssuePollMinutes = 1;
    });
    clock.now = new Date(NOW.getTime() + 6 * 60_000);
    await issues.pollIfDue();
    expect(listCalls(await ghCalls()).length).toBe(first + 2);
  });

  it("a different query drops the saved ETag", async () => {
    const { repos, repo, issues, script, ghCalls } = await setup();
    await script({ etag: 'W/"one"', login: "me", issues: [] });
    await repos.update(repo.id, { githubIssues: { mode: "any" } });
    await issues.pollAll();
    await repos.update(repo.id, { githubIssues: { mode: "mine" } });
    await issues.pollAll();
    expect(listCalls(await ghCalls()).at(-1)).not.toContain("-H");
  });

  it("skips hidden repos", async () => {
    const { repos, repo, issues, script, ghCalls } = await setup();
    await script({ issues: [issue(5, "2026-11-22T00:00:00Z")] });
    await repos.update(repo.id, { githubIssues: { mode: "any" } });
    await repos.setHidden(repo.id, true);
    await issues.pollAll();
    expect(await ghCalls()).toEqual([]);
  });

  it("turning import off clears the baseline", async () => {
    const { repos, repo } = await setup();
    await repos.update(repo.id, { githubIssues: { mode: "any" } });
    await repos.update(repo.id, { githubIssues: { mode: "off" } });
    expect((await repos.get(repo.id)).githubIssues.since).toBeNull();
  });

  it("says when gh is missing or logged out", async () => {
    const missing = await setup({ gh: join(await tempDir(), "no-such-gh") });
    await missing.repos.update(missing.repo.id, { githubIssues: { mode: "any" } });
    await missing.issues.pollAll();
    expect(missing.issues.status(missing.repo.id).error).toBe("GitHub CLI not found. Install it and run gh auth login.");

    const out = await setup();
    await out.script({ status: 401 });
    await out.repos.update(out.repo.id, { githubIssues: { mode: "any" } });
    await out.issues.pollAll();
    expect(out.issues.status(out.repo.id).error).toBe("Log in with gh auth login.");

    await out.repos.update(out.repo.id, { githubIssues: { mode: "mine" } });
    await out.issues.pollAll();
    expect(out.issues.status(out.repo.id).error).toBe("Log in with gh auth login.");
  });

  it("closes the issue with a comment when its task is marked finished (closeOnFinish)", async () => {
    const { repos, repo, issues, queue, script, ghCalls } = await setup();
    await repos.update(repo.id, { githubIssues: { mode: "any", closeOnFinish: true } });
    await script({ state: "open", issues: [issue(9, "2026-11-22T00:00:00Z")] });
    await issues.pollAll();
    const [task] = await queue.list();
    await waitFor(async () => (await queue.list()).find((t) => t.id === task?.id && t.status === "needs-review"));
    await queue.markFinished(task?.id as string);
    const calls = await waitFor(async () => {
      const all = await ghCalls();
      return all.some((c) => c.includes("PATCH")) && all;
    });
    expect(calls).toContainEqual(["api", "-X", "POST", "repos/o/n/issues/9/comments", "-f", "body=Done."]);
    expect(calls).toContainEqual(["api", "-X", "PATCH", "repos/o/n/issues/9", "-f", "state=closed", "-f", "state_reason=completed"]);
  });

  it("names the new commit, and leaves closed issues and repos without closeOnFinish alone", async () => {
    const { repos, repo, issues, script, ghCalls, repoPath } = await setup();
    const head = sh(repoPath, "rev-parse", "HEAD").trim();
    const task = {
      id: "task_0001_x",
      repo: repo.id,
      checkout: { ref: "main", commit: "0".repeat(40) },
      source: { kind: "github-issue", repo: "o/n", number: 3, url: "u" },
    } as Task;

    await issues.closeIssueOnFinish(task); // closeOnFinish is off
    expect(await ghCalls()).toEqual([]);

    await repos.update(repo.id, { githubIssues: { closeOnFinish: true } });
    await script({ state: "closed" });
    await issues.closeIssueOnFinish(task);
    expect((await ghCalls()).some((c) => c.includes("-X"))).toBe(false);

    await script({ state: "open" });
    await issues.closeIssueOnFinish(task);
    expect(await ghCalls()).toContainEqual(["api", "-X", "POST", "repos/o/n/issues/3/comments", "-f", `body=Done in ${head.slice(0, 7)}.`]);
  });
});

describe("pull requests (commit graph sidebar)", () => {
  it("lists the repo's open PRs through gh pr list, newest first", async () => {
    const { repo, issues, script, ghCalls } = await setup();
    await script({
      login: "me",
      pulls: [
        {
          number: 3,
          title: "Add a thing",
          author: { login: "alice" },
          headRefName: "feat/thing",
          baseRefName: "main",
          isCrossRepository: false,
          headRepositoryOwner: { login: "o" },
          isDraft: false,
          reviewDecision: "APPROVED",
          url: "https://github.com/o/n/pull/3",
          updatedAt: "2026-11-21T00:00:00Z",
        },
        {
          number: 5,
          title: "WIP from a fork",
          author: { login: "bob" },
          headRefName: "patch-1",
          baseRefName: "main",
          isCrossRepository: true,
          headRepositoryOwner: { login: "bob" },
          isDraft: true,
          reviewDecision: "",
          url: "https://github.com/o/n/pull/5",
          updatedAt: "2026-11-22T00:00:00Z",
        },
      ],
    });
    const res = await issues.pullRequests(repo);
    expect(res.error).toBeNull();
    expect(res.slug).toBe("o/n");
    expect(res.pulls.map((p) => p.number)).toEqual([5, 3]);
    expect(res.pulls[0]).toMatchObject({ author: "bob", head: "patch-1", fork: true, headOwner: "bob", draft: true, review: null });
    expect(res.pulls[1]).toMatchObject({ author: "alice", head: "feat/thing", base: "main", fork: false, review: "APPROVED" });
    const call = (await ghCalls()).find((c) => c[0] === "pr");
    expect(call?.slice(0, 7)).toEqual(["pr", "list", "--repo", "o/n", "--state", "open", "--limit"]);
  });

  it("says why when gh is logged out or origin isn't on GitHub", async () => {
    const { repo, issues, script, repoPath } = await setup();
    await script({});
    expect((await issues.pullRequests(repo)).error).toBe("Log in with gh auth login.");
    sh(repoPath, "remote", "set-url", "origin", "https://gitlab.com/o/n.git");
    expect(await issues.pullRequests(repo)).toEqual({ slug: null, pulls: [], error: "Not a GitHub repo" });
  });
});
