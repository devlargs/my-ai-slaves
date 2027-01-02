import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { chmod, mkdir, readFile, rename, rm, utimes, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { type ActivityEntry, type Attachment, CreateTaskRequest, NO_REPO, type Task, type TaskView } from "@my-ai-slaves/shared";
import { createAdapters } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import { RepoGit } from "../src/services/repo-git";
import { type Broadcaster, nullBroadcaster } from "../src/services/common";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { eventsFromActivity, PAUSED_NOTE, QueueService, TASK_PAUSED_NOTE, statusBeforeEnd } from "../src/services/queue-service";
import { RepoService } from "../src/services/repo-service";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const FAKE_CLAUDE = fakeCli("fake-claude");
const FAKE_CURSOR = fakeCli("fake-cursor");

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
const head = (cwd: string) => sh(cwd, "rev-parse", "--abbrev-ref", "HEAD").trim();
/** The app must never create ai/ (or any) branches. */
const aiBranches = (cwd: string) => sh(cwd, "branch", "--list", "ai/*").trim();

async function makeRepo(dir: string, name = "my-repo"): Promise<string> {
  const repo = join(dir, name);
  await mkdir(repo);
  sh(repo, "init", "-q", "-b", "main");
  sh(repo, "config", "user.email", "test@example.com");
  sh(repo, "config", "user.name", "Test");
  await writeFile(join(repo, "README.md"), "hello\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "init");
  return repo;
}

interface Received {
  cli: "claude" | "cursor";
  label: string;
  cwd: string;
  args: string[];
  prompt: string;
}

async function setup(chain = ["work_1-claude", "work_2-cursor"], broadcaster: Broadcaster = nullBroadcaster, schedulerRetryMs?: number, longRunMs?: number) {
  await chmod(FAKE_CLAUDE, 0o755);
  await chmod(FAKE_CURSOR, 0o755);
  const dir = await tempDir();
  // The fake CLIs append exactly what they received here.
  const promptLog = join(dir, "received.ndjson");
  process.env.FAKE_PROMPT_LOG = promptLog;
  const received = async (): Promise<Received[]> =>
    (await readFile(promptLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));

  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger() });
  await stores.settings.update((s) => {
    s.providers["claude-code"].binary = FAKE_CLAUDE;
    s.providers["cursor-agent"].binary = FAKE_CURSOR;
    s.basePrompt = "GLOBAL RULES";
  });
  const adapters = createAdapters();
  const accounts = new AccountService(stores, adapters, nullBroadcaster);
  for (const label of ["work_1-claude", "work_2-cursor", "personal-claude"]) {
    await accounts.create(label, label.includes("cursor") ? "cursor-agent" : "claude-code");
  }
  const repos = new RepoService(stores);
  const repo = await repos.register(await makeRepo(dir));
  await repos.update(repo.id, { accountChain: chain });
  await (await repos.prompts(repo.id)).create("Repo rules", "REPO RULES", { default: true });
  const assembler = new PromptAssembler({
    globalBasePrompt: async () => (await stores.settings.read()).basePrompt,
  });
  const attachments = new AttachmentStore(stores.paths.attachmentsDir);
  const prompts = new PromptLibrary(stores);
  const queue = new QueueService({
    stores,
    accounts,
    repos,
    git: new RepoGit(),
    assembler,
    adapters,
    broadcaster,
    attachments,
    prompts,
    schedulerRetryMs,
    longRunMs,
  });
  await queue.init();
  return { dir, stores, accounts, repos, queue, repo, attachments, prompts, received };
}

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, timeoutMs = 10000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value as T;
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
}

const taskWith = (queue: QueueService, id: string, status: string) => () =>
  queue.list().then((ts) => ts.find((t) => t.id === id && t.status === status));

const FULL = (message: string) => `GLOBAL RULES\n\nREPO RULES\n\n${message}`;

describe("eventsFromActivity", () => {
  const entry = (event: string, detail: string, data?: Record<string, unknown>, at = "2026-01-01T00:00:00.000Z") =>
    ({ at, taskId: "t", repo: "r", account: null, event, detail, data }) as Parameters<typeof eventsFromActivity>[0][number];
  it("rebuilds what you sent, messages, tool calls, edits and warnings", () => {
    const events = eventsFromActivity([
      entry("queued", "Queued: x", { message: "do it" }),
      entry("started", "Started", { kind: "fresh", repoPrompts: [{ name: "Rules" }], boundPrompts: [] }),
      entry("tool-call", "Bash: npm test", { callId: "c1", tool: "Bash" }),
      entry("file-edit", "src/a.ts"),
      entry("message", "done", { text: "done in full" }),
      entry("warning", "careful"),
    ]);
    expect(events).toEqual([
      { kind: "user", text: "do it", reply: false, attachments: [], prompts: ["Rules"], at: "2026-01-01T00:00:00.000Z" },
      { kind: "tool-start", callId: "c1", tool: "Bash", summary: "npm test" },
      { kind: "tool-end", callId: "c1", ok: true, summary: "" },
      { kind: "file-edit", path: "src/a.ts" },
      { kind: "message", text: "done in full" },
      { kind: "warning", text: "careful" },
    ]);
  });

  it("times each run: from its start to the entry that ends it", () => {
    const events = eventsFromActivity([
      entry("queued", "Queued: x", { message: "do it" }),
      entry("started", "Started", { kind: "fresh" }, "2026-01-01T00:00:00.000Z"),
      entry("limit-hit", "limit", {}, "2026-01-01T00:01:00.000Z"),
      entry("fallback", "retrying", {}, "2026-01-01T00:01:01.000Z"),
      entry("started", "Started", { kind: "fresh" }, "2026-01-01T00:02:00.000Z"),
      entry("finished", "Finished", {}, "2026-01-01T00:05:00.000Z"),
      entry("reply", "Reply", { message: "more" }, "2026-01-01T00:06:00.000Z"),
      entry("started", "Started", { kind: "reply" }, "2026-01-01T00:06:01.000Z"),
    ]);
    expect(events.filter((e) => e.kind === "user" || e.kind === "run-end").map((e) => [e.kind, e.at])).toEqual([
      ["user", "2026-01-01T00:00:00.000Z"],
      ["run-end", "2026-01-01T00:01:00.000Z"],
      ["user", "2026-01-01T00:02:00.000Z"],
      ["run-end", "2026-01-01T00:05:00.000Z"],
      ["user", "2026-01-01T00:06:01.000Z"],
    ]);
  });
});

describe("QueueService: runs in the repo as it is (no branches, no worktrees)", () => {
  it("runs in the repo as it's checked out: no branch created, switched or committed", async () => {
    const { queue, stores, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "add a greeting" });
    expect(created.id).toBe("task_0001_add-a-greeting");

    const done = await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(done.branch).toBeNull();
    expect(done.checkout).toEqual({ ref: "main", commit: sh(repo.path, "rev-parse", "HEAD").trim() });

    // The CLI ran in the repo folder itself and received global + repo base prompts + the message.
    const [call] = await received();
    expect(call?.cwd).toBe(repo.path);
    expect(call?.prompt).toBe(FULL("add a greeting"));

    // What the agent left is just there, uncommitted; no branch, no commit, no worktree.
    expect(head(repo.path)).toBe("main");
    expect(aiBranches(repo.path)).toBe("");
    expect(sh(repo.path, "log", "--format=%s").trim()).toBe("init");
    expect(sh(repo.path, "status", "--porcelain").trim()).toBe("?? out-work_1-claude.txt");
    expect(sh(repo.path, "worktree", "list").trim().split("\n")).toHaveLength(1);

    const started = (await stores.activity.forTask(created.id)).find((e) => e.event === "started");
    expect(started?.data?.prompt).toBe(FULL("add a greeting"));
    expect(started?.data?.cwd).toBe(repo.path);
    expect(started?.data?.ref).toBe("main");
    expect(started?.data?.layers).toEqual([
      { name: "global", included: true },
      { name: "repo", included: true },
      { name: "prompts", included: false },
      { name: "message", included: true },
      { name: "repos", included: false },
      { name: "attachments", included: false },
    ]);

    // The diff shows what changed in the checkout since the task started, new files included.
    const diff = await queue.diff(created.id);
    expect(diff).toMatchObject({ ref: "main", startedOn: done.checkout, repoPath: repo.path });
    expect(diff.patch).toContain("out-work_1-claude.txt");
  });

  it("a task's diff shows only what its own prompts changed, one prompt at a time", async () => {
    const { queue, repo } = await setup();
    await writeFile(join(repo.path, "README.md"), "my edit from before\n");
    const one = await queue.create({ repo: repo.id, message: "first task" });
    await waitFor(taskWith(queue, one.id, "needs-review"));
    // Your own edit, then another task, after it.
    await writeFile(join(repo.path, "mine.txt"), "mine\n");
    const two = await queue.create({ repo: repo.id, message: "COMMIT second task" });
    await waitFor(taskWith(queue, two.id, "needs-review"));

    const first = await queue.diff(one.id);
    expect(first.patch).toContain("+first task");
    expect(first.patch).not.toMatch(/README|mine\.txt|leftover|second task/);
    const second = await queue.diff(two.id);
    expect(second.patch).toContain("leftover.txt");
    expect(second.patch).not.toMatch(/README|mine\.txt/);

    await queue.reply(one.id, "and a reply");
    await waitFor(async () => (await queue.diff(one.id)).runs?.length === 2);
    await waitFor(taskWith(queue, one.id, "needs-review"));
    const reply = await queue.diff(one.id);
    expect(reply.run).toBe(1);
    expect(reply.runs?.map((r) => [r.prompt, r.text])).toEqual([[0, "first task"], [1, "and a reply"]]);
    expect(reply.patch).toContain("+and a reply");
    expect((await queue.diff(one.id, 0)).patch).toBe(first.patch);
    await expect(queue.diff(one.id, 7)).rejects.toThrow(/no recorded changes/);

    // The same in History.
    await queue.markFinished(one.id);
    expect((await queue.diff(one.id, 0)).patch).toBe(first.patch);
  });

  it("keeps the 5-hour and weekly usage a run reports on its account, out of the live output", async () => {
    const { queue, stores, accounts, repo } = await setup();
    expect((await accounts.list()).every((a) => a.usageLimits === null)).toBe(true);
    const created = await queue.create({ repo: repo.id, message: "USAGE check" });
    await waitFor(taskWith(queue, created.id, "needs-review"));

    const view = (await accounts.list()).find((a) => a.id === "work_1-claude");
    expect(view?.usageLimits?.session?.utilization).toBe(0.06);
    expect(view?.usageLimits?.weekly?.utilization).toBe(0.41);
    expect((await stores.usageLimits.read()).accounts["work_1-claude"]).toEqual(view?.usageLimits);
    expect((await accounts.list()).find((a) => a.id === "personal-claude")?.usageLimits).toBeNull();
    expect(queue.replay(created.id).events.some((e) => (e.kind as string) === "usage-limits")).toBe(false);

    // Read back after a restart.
    const again = new AccountService(stores, createAdapters(), nullBroadcaster);
    await again.loadUsageLimits();
    expect((await again.list()).find((a) => a.id === "work_1-claude")?.usageLimits).toEqual(view?.usageLimits);
  });

  it("streams background tasks' progress and activity to the live output, never to the activity log", async () => {
    const { queue, stores, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "BACKGROUND check" });
    await waitFor(taskWith(queue, created.id, "needs-review"));

    const events = queue.replay(created.id).events;
    const background = events.filter((e) => e.kind.startsWith("background"));
    expect(background).toEqual([
      { kind: "background", id: "a1", description: "Find bugs", done: false, taskType: "agent" },
      { kind: "background", id: "b1", description: "npm run dev", done: false, taskType: "command" },
      { kind: "background-activity", id: "a1", event: { kind: "tool-start", callId: "g1", tool: "Grep", summary: "TODO" } },
      // Three reports in a row, two of a1's: only its latest is kept.
      { kind: "background-progress", id: "b1", tokens: 0, toolUses: 0, durationMs: 1000 },
      { kind: "background-progress", id: "a1", lastTool: "Grep", tokens: 12400, toolUses: 7, durationMs: 2000 },
      { kind: "background-activity", id: "a1", event: { kind: "tool-end", callId: "g1", ok: true, summary: "a.ts:1" } },
      { kind: "background", id: "a1", description: "Find bugs", done: true, taskType: "agent", status: "completed", summary: "Found 2 bugs" },
    ]);
    // The subagent's Grep is not in the main output.
    expect(events.some((e) => e.kind === "tool-start" && e.tool === "Grep")).toBe(false);
    const logged = await stores.activity.forTask(created.id);
    expect(logged.some((e) => e.event === "tool-call" && e.detail.startsWith("Grep"))).toBe(false);
  });

  it("stays on whatever branch you're on, and the diff follows commits the agent makes", async () => {
    const { queue, repo } = await setup();
    sh(repo.path, "checkout", "-q", "-b", "feature/mine");
    const created = await queue.create({ repo: repo.id, message: "COMMIT small fix" });
    const done = await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(head(repo.path)).toBe("feature/mine");
    expect(done.checkout?.ref).toBe("feature/mine");
    expect(aiBranches(repo.path)).toBe("");
    // The agent committed by itself (its prompts said so); the app made no commit of its own.
    expect(sh(repo.path, "log", "--format=%s", "main..feature/mine").trim()).toBe("feat: agent work");
    const { patch } = await queue.diff(created.id);
    expect(patch).toContain("out-work_1-claude.txt");
    expect(patch).toContain("leftover.txt");
  });

  it("doesn't wait for or touch your uncommitted changes", async () => {
    const { queue, repo } = await setup();
    await writeFile(join(repo.path, "README.md"), "my unsaved work\n");
    const created = await queue.create({ repo: repo.id, message: "do something" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(await readFile(join(repo.path, "README.md"), "utf8")).toBe("my unsaved work\n");
    expect(head(repo.path)).toBe("main");
    expect(aiBranches(repo.path)).toBe("");
  });

  it("gives a local Claude account your personal ~/.claude/skills through --add-dir, with no prompt text", async () => {
    const home = await tempDir();
    await mkdir(join(home, "skills", "hallmark"), { recursive: true });
    await writeFile(join(home, "skills", "hallmark", "SKILL.md"), "---\ndescription: Design system\n---\nx\n");
    const saved = process.env.SLAVES_CLAUDE_HOME;
    process.env.SLAVES_CLAUDE_HOME = home;
    try {
      const { queue, repo, received } = await setup();
      const created = await queue.create({ repo: repo.id, message: "/hallmark tidy it" });
      await waitFor(taskWith(queue, created.id, "needs-review"));
      const [call] = await received();
      expect(call?.prompt).toBe(FULL("/hallmark tidy it"));
      const at = call?.args.lastIndexOf("--add-dir") ?? -1;
      expect(at).toBeGreaterThan(-1);
      const bridge = call?.args[at + 1] as string;
      expect(await readFile(join(bridge, ".claude", "skills", "hallmark", "SKILL.md"), "utf8")).toContain("Design system");
    } finally {
      process.env.SLAVES_CLAUDE_HOME = saved;
    }
  });

  it("passes attached files to the CLI as paths", async () => {
    const { queue, repo, attachments, received } = await setup();
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const file = await attachments.save(png, "screen shot.png", "image/png");
    const created = await queue.create({ repo: repo.id, message: "fix what it shows", attachmentIds: [file.id] });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const [call] = await received();
    expect(call?.prompt).toBe(`${FULL("fix what it shows")}\n\nAttached files:\n- ${attachments.pathOf(file)}`);
    expect(call?.args).toEqual(expect.arrayContaining(["--add-dir", attachments.dirOf(file.id)]));
    await expect(
      queue.create({ repo: repo.id, message: "x", attachmentIds: ["00000000-0000-4000-8000-000000000000"] }),
    ).rejects.toThrow("missing");
  });

  it("deletes a task's files when it leaves the queue, unless a saved prompt still uses them", async () => {
    const { queue, repo, attachments, prompts } = await setup();
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const own = await attachments.save(png, "own.png", "image/png");
    const shared = await attachments.save(png, "shared.png", "image/png");
    await prompts.create("Design", "MATCH IT", { attachments: [shared] });
    const done = await queue.create({ repo: repo.id, message: "look", attachmentIds: [own.id, shared.id] });
    await waitFor(taskWith(queue, done.id, "needs-review"));
    const reply = await attachments.save(png, "reply.png", "image/png");
    await queue.reply(done.id, "and this", [reply.id]);
    await waitFor(taskWith(queue, done.id, "needs-review"));
    await queue.markFinished(done.id);
    await queue.settleAttachments();
    expect(await attachments.find(own.id)).toBeNull();
    expect(await attachments.find(reply.id)).toBeNull();
    expect(await attachments.find(shared.id)).not.toBeNull();

    const draftFile = await attachments.save(png, "draft.png", "image/png");
    const draft = await queue.create({ repo: repo.id, message: "later", attachmentIds: [draftFile.id], draft: true });
    await queue.discard(draft.id);
    await queue.settleAttachments();
    expect(await attachments.find(draftFile.id)).toBeNull();
  });

  it("keeps a draft in its repo's backlog and gives it back unchanged", async () => {
    const { queue, repo, stores, repos } = await setup();
    const saved = async (id: string) => (await stores.queue.read()).tasks.find((t) => t.id === id);
    const draft = await queue.create({ repo: repo.id, message: "some day", model: "opus", draft: true });
    const before = await saved(draft.id);
    await queue.setBacklog(draft.id, true);
    expect(await saved(draft.id)).toMatchObject({ status: "draft", backlog: true, message: "some day", model: "opus" });
    await expect(repos.assertRemovable(repo.id)).rejects.toThrow(/\(backlog\).*Backlogs tab/);

    await queue.setBacklog(draft.id, false);
    const after = await saved(draft.id);
    expect(after).not.toHaveProperty("backlog");
    expect({ ...after, updatedAt: null }).toEqual({ ...before, updatedAt: null });

    const task = await queue.create({ repo: repo.id, message: "now" });
    await expect(queue.setBacklog(task.id, true)).rejects.toThrow("Only a draft can be added to the backlog.");
    const bare = await queue.create({ repo: NO_REPO, message: "a question", draft: true });
    await expect(queue.setBacklog(bare.id, true)).rejects.toThrow("no repository has no backlog");
    await waitFor(taskWith(queue, task.id, "needs-review"));
  });

  it("pins only a review task and locks it until it is unpinned", async () => {
    const { queue, repo, stores } = await setup();
    const waiting = await queue.create({ repo: repo.id, message: "later", draft: true });
    await expect(queue.setPinned(waiting.id, true)).rejects.toThrow("Only a task waiting for review can be pinned.");

    const task = await queue.create({ repo: repo.id, message: "keep me" });
    await waitFor(taskWith(queue, task.id, "needs-review"));
    await queue.setPinned(task.id, true);
    expect((await stores.queue.read()).tasks.find((t) => t.id === task.id)?.pinned).toBe(true);

    const locked = "This task is pinned. Unpin it first.";
    await expect(queue.markFinished(task.id)).rejects.toThrow(locked);
    await expect(queue.discard(task.id)).rejects.toThrow(locked);
    await expect(queue.editAsDraft(task.id)).rejects.toThrow(locked);
    await expect(queue.retry(task.id)).rejects.toThrow(locked);
    const still = (await stores.queue.read()).tasks.find((t) => t.id === task.id);
    expect(still?.status).toBe("needs-review");
    expect(still?.replies).toEqual([]);

    await queue.setPinned(task.id, false);
    expect((await stores.queue.read()).tasks.find((t) => t.id === task.id)).not.toHaveProperty("pinned");
    await queue.markFinished(task.id);
    expect((await stores.queue.read()).tasks.some((t) => t.id === task.id)).toBe(false);
  });

  it("sweeps old attachment folders nothing refers to", async () => {
    const { queue, repo, attachments } = await setup();
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const orphan = await attachments.save(png, "orphan.png", "image/png");
    const used = await attachments.save(png, "used.png", "image/png");
    await queue.create({ repo: repo.id, message: "keep", attachmentIds: [used.id], draft: true });
    await queue.sweepAttachments(); // a day old at least: both are new
    expect(await attachments.find(orphan.id)).not.toBeNull();
    await queue.sweepAttachments(0);
    expect(await attachments.find(orphan.id)).toBeNull();
    expect(await attachments.find(used.id)).not.toBeNull();
  });

  it("sends bound saved prompts between the repo base prompt and the message, in library order", async () => {
    const { queue, repo, prompts, received, stores } = await setup();
    const jira = await prompts.create("Analyze Jira ticket", "JIRA STEPS");
    const plan = await prompts.create("Plan first", "PLAN FIRST");
    // Picked in reverse order: still sent in library order.
    const created = await queue.create({ repo: repo.id, message: "FT-123", promptIds: [plan.id, jira.id] });
    expect(created.promptIds).toEqual([jira.id, plan.id]);
    await waitFor(taskWith(queue, created.id, "needs-review"));

    const [call] = await received();
    expect(call?.prompt).toBe("GLOBAL RULES\n\nREPO RULES\n\nJIRA STEPS\n\nPLAN FIRST\n\nFT-123");
    const started = (await stores.activity.forTask(created.id)).find((e) => e.event === "started");
    expect(started?.data?.boundPrompts).toEqual([
      { id: "analyze-jira-ticket", name: "Analyze Jira ticket" },
      { id: "plan-first", name: "Plan first" },
    ]);
    expect((started!.data!.layers as { name: string; included: boolean }[]).map((l) => l.name)).toEqual([
      "global",
      "repo",
      "prompts",
      "message",
      "repos",
      "attachments",
    ]);
  });

  it("queues a task with no message when a saved prompt is bound: titled after the prompt, which is sent alone", async () => {
    const { queue, repo, prompts, received } = await setup();
    const review = await prompts.create("Review the branch", "REVIEW STEPS");
    await expect(queue.create({ repo: repo.id, message: "  " })).rejects.toThrow("The task message is empty");
    const created = await queue.create({ repo: repo.id, message: "", promptIds: [review.id] });
    expect(created.title).toBe("Review the branch");
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const [call] = await received();
    expect(call?.prompt).toBe("GLOBAL RULES\n\nREPO RULES\n\nREVIEW STEPS");
  });

  it("refuses a task whose only content is a blank bound prompt", async () => {
    const { queue, repo, prompts } = await setup();
    const blank = await prompts.create("Blank", "   ");
    await expect(queue.create({ repo: repo.id, message: "", promptIds: [blank.id] })).rejects.toThrow("The task message is empty");
    expect(await queue.list()).toHaveLength(0);
  });

  it("fails (instead of retrying forever) a task whose only bound prompt was deleted before it ran", async () => {
    const { queue, repo, prompts, received, stores } = await setup();
    const only = await prompts.create("Only", "ONLY STEPS");
    const blocker = await queue.create({ repo: repo.id, message: "SLOW first" });
    const task = await queue.create({ repo: repo.id, message: "", promptIds: [only.id] });
    await prompts.remove(only.id);
    await waitFor(async () => queue.replay(blocker.id).events.length > 0);
    await queue.cancel(blocker.id);
    await waitFor(async () => (await stores.activity.forTask(task.id)).some((e) => e.event === "failed"));
    expect((await queue.list()).some((t) => t.id === task.id)).toBe(false);
    const failed = (await stores.activity.forTask(task.id)).find((e) => e.event === "failed");
    expect(failed?.detail).toContain("The task message is empty");
    expect((await received()).some((c) => c.prompt.includes("ONLY STEPS"))).toBe(false);
  });

  it("uses a bound prompt's latest text at run time, and skips (with a warning) one deleted before it ran", async () => {
    const { queue, repo, prompts, received, stores } = await setup();
    const a = await prompts.create("Style", "OLD STYLE");
    const b = await prompts.create("Gone soon", "BYE");
    const blocker = await queue.create({ repo: repo.id, message: "SLOW first" });
    const task = await queue.create({ repo: repo.id, message: "go", promptIds: [a.id, b.id] });
    await prompts.update(a.id, { body: "NEW STYLE" });
    await prompts.remove(b.id);
    await waitFor(async () => queue.replay(blocker.id).events.length > 0);
    await queue.cancel(blocker.id);
    await waitFor(taskWith(queue, task.id, "needs-review"));

    const call = (await received()).find((c) => c.prompt.endsWith("go"));
    expect(call?.prompt).toBe("GLOBAL RULES\n\nREPO RULES\n\nNEW STYLE\n\ngo");
    const history = await stores.activity.forTask(task.id);
    expect(history.some((e) => e.event === "warning" && e.detail.includes("gone-soon"))).toBe(true);
    // The run's token usage is on its finished entry and in the Statistics records.
    expect(history.find((e) => e.event === "finished")?.data?.usage).toEqual({
      inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40, costUsd: 0.01,
    });
    expect(stores.activity.usageRecords().filter((r) => r.taskId === task.id)).toHaveLength(1);
    await expect(queue.create({ repo: repo.id, message: "x", promptIds: ["nope"] })).rejects.toThrow("Unknown saved prompt");
  });

  it("sends only the repo prompts ticked for the task, in the repo's order; omitted = the default ones", async () => {
    const { queue, repo, repos, received, stores } = await setup();
    const list = await repos.prompts(repo.id);
    const fe = await list.create("Frontend", "FRONTEND NOTES");
    const be = await list.create("Backend", "BACKEND NOTES");

    // Picked: Backend + the default "Repo rules", in reverse. Frontend not ticked, so not sent.
    const picked = await queue.create({ repo: repo.id, message: "api work", repoPromptIds: [be.id, "repo-rules"] });
    expect(picked.repoPromptIds).toEqual(["repo-rules", be.id]);
    await waitFor(taskWith(queue, picked.id, "needs-review"));
    // None ticked: no repo layer at all.
    const none = await queue.create({ repo: repo.id, message: "bare", repoPromptIds: [] });
    await waitFor(taskWith(queue, none.id, "needs-review"));
    // Not given (API / scripts): the default ones.
    const defaults = await queue.create({ repo: repo.id, message: "defaults" });
    expect(defaults.repoPromptIds).toEqual(["repo-rules"]);
    await waitFor(taskWith(queue, defaults.id, "needs-review"));

    const calls = await received();
    expect(calls.map((c) => c.prompt)).toEqual([
      "GLOBAL RULES\n\nREPO RULES\n\nBACKEND NOTES\n\napi work",
      "GLOBAL RULES\n\nbare",
      "GLOBAL RULES\n\nREPO RULES\n\ndefaults",
    ]);
    expect(calls.some((c) => c.prompt.includes("FRONTEND"))).toBe(false);
    const started = (await stores.activity.forTask(picked.id)).find((e) => e.event === "started");
    expect(started?.data?.repoPrompts).toEqual([
      { repo: repo.id, id: "repo-rules", name: "Repo rules" },
      { repo: repo.id, id: "backend", name: "Backend" },
    ]);
    await expect(queue.create({ repo: repo.id, message: "x", repoPromptIds: [fe.id, "nope"] })).rejects.toThrow("Unknown repo prompt");
  });

  it("a task queued before repos had several prompts sends the repo's default ones", async () => {
    const { queue, repo, received, stores } = await setup();
    await stores.queue.update((q) => {
      q.tasks.push({
        id: "task_0099_legacy",
        title: "legacy",
        repo: repo.id,
        status: "pending",
        message: "old task",
        attachments: [],
        promptIds: [],
        repoPromptIds: null,
        extraRepos: [],
        checkout: null,
        accountOverride: null,
        model: null,
        effort: null,
        mode: "auto",
        currentAccount: null,
        branch: null,
        session: null,
        replies: [],
        pendingReply: null,
        fallbacks: 0,
        resumeOnStart: false,
        source: null,
        createdAt: "2026-11-18T10:00:00+08:00",
        updatedAt: "2026-11-18T10:00:00+08:00",
      });
    });
    await queue.init();
    await waitFor(taskWith(queue, "task_0099_legacy", "needs-review"));
    expect((await received())[0]?.prompt).toBe("GLOBAL RULES\n\nREPO RULES\n\nold task");
  });

  it("replies can bind saved prompts too", async () => {
    const { queue, repo, prompts, received } = await setup();
    const p = await prompts.create("Commit style", "CONVENTIONAL COMMITS");
    const created = await queue.create({ repo: repo.id, message: "first" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    await queue.reply(created.id, "and commit it", [], [p.id]);
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null && t.replies.length === 1;
    });
    expect((await received()).at(-1)?.prompt).toBe("CONVENTIONAL COMMITS\n\nand commit it");
  });

  it("a repo skill is used by writing /name in the message: sent as typed, kept only when it's really there, and logged", async () => {
    const { queue, repo, stores, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "/review the login change", skills: ["review", "deploy"] });
    expect(created.skills).toEqual(["review"]);
    await waitFor(taskWith(queue, created.id, "needs-review"));
    // No text is added for it: the CLI expands the /name it finds in the message.
    expect((await received()).at(-1)?.prompt).toBe(FULL("/review the login change"));
    const started = (await stores.activity.forTask(created.id)).find((e) => e.event === "started");
    expect(started?.data?.skills).toEqual(["review"]);
    const sent = queue.replay(created.id).events.find((e) => e.kind === "user");
    expect(sent).toMatchObject({ kind: "user", skills: ["review"] });
    expect(eventsFromActivity(await stores.activity.forTask(created.id)).find((e) => e.kind === "user")).toMatchObject({ skills: ["review"] });

    await queue.reply(created.id, "now /deploy it", [], [], undefined, ["deploy", "review"]);
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null && t.replies.length === 1;
    });
    const t = (await queue.list()).find((x) => x.id === created.id);
    expect(t?.replies[0]?.skills).toEqual(["deploy"]);
    expect((await received()).at(-1)?.prompt).toBe("now /deploy it");

    const plain = await queue.create({ repo: repo.id, message: "no skills here", skills: ["review"] });
    expect(plain.skills).toBeUndefined();
  });

  it("a reply can switch a planned task to Auto, so the approved plan runs without plan mode", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "plan it", mode: "plan" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const planArgs = (await received()).at(-1)?.args ?? [];
    expect(planArgs[planArgs.indexOf("--permission-mode") + 1]).toBe("plan");
    await queue.reply(created.id, "approved", [], [], "auto");
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null && t.replies.length === 1;
    });
    const t = (await queue.list()).find((x) => x.id === created.id);
    expect(t?.mode).toBe("auto");
    expect(t?.replies[0]?.mode).toBe("auto");
    const replyArgs = (await received()).at(-1)?.args ?? [];
    expect(replyArgs).toContain("--resume");
    expect(replyArgs[replyArgs.indexOf("--permission-mode") + 1]).not.toBe("plan");
  });

  it("sends a prompt's screenshots with it: repo prompts' and saved prompts' files before the message's", async () => {
    const { queue, repo, repos, prompts, attachments, received } = await setup();
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const [r1, s1, s2, m1] = await Promise.all(
      ["repo.png", "saved-1.png", "saved-2.png", "message.png"].map((n) => attachments.save(png, n, "image/png")),
    );
    const list = await repos.prompts(repo.id);
    await list.update("repo-rules", { attachments: [r1 as Attachment] });
    const saved = await prompts.create("Design", "MATCH THE DESIGN", { attachments: [s1 as Attachment, s2 as Attachment] });
    expect(saved.attachments.map((a) => a.name)).toEqual(["saved-1.png", "saved-2.png"]);

    const created = await queue.create({ repo: repo.id, message: "build it", promptIds: [saved.id], attachmentIds: [m1?.id as string] });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const [call] = await received();
    const paths = [r1, s1, s2, m1].map((a) => `- ${attachments.pathOf(a as Attachment)}`).join("\n");
    expect(call?.prompt).toBe(`GLOBAL RULES\n\nREPO RULES\n\nMATCH THE DESIGN\n\nbuild it\n\nAttached files:\n${paths}`);
    for (const a of [r1, s1, s2, m1]) {
      expect(call?.args).toEqual(expect.arrayContaining(["--add-dir", attachments.dirOf((a as Attachment).id)]));
    }

    // A reply that binds the prompt again sends its files again, but not the repo prompt's.
    await queue.reply(created.id, "again", [], [saved.id]);
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null && t.replies.length === 1;
    });
    const replyPaths = [s1, s2].map((a) => `- ${attachments.pathOf(a as Attachment)}`).join("\n");
    expect((await received()).at(-1)?.prompt).toBe(`MATCH THE DESIGN\n\nagain\n\nAttached files:\n${replyPaths}`);
  });

  it("Claude never gets its worktree tools", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "anything" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const [call] = await received();
    const i = call!.args.indexOf("--disallowedTools");
    expect(call!.args.slice(i + 1, i + 7)).toEqual([
      "EnterWorktree",
      "ExitWorktree",
      "Bash(git worktree *)",
      "Agent(isolation:worktree)",
      // Nor its /loop timers: they keep a finished run alive and silent.
      "ScheduleWakeup",
      "CronCreate",
    ]);
  });

  it("a task's model and effort reach Claude as --model / --effort; without them neither flag is sent", async () => {
    const { queue, repo, received } = await setup();
    const picked = await queue.create({ repo: repo.id, message: "think hard", model: "opus", effort: "xhigh" });
    await waitFor(taskWith(queue, picked.id, "needs-review"));
    const args = (await received()).at(-1)!.args;
    expect(args.slice(args.indexOf("--model"), args.indexOf("--model") + 2)).toEqual(["--model", "opus"]);
    expect(args.slice(args.indexOf("--effort"), args.indexOf("--effort") + 2)).toEqual(["--effort", "xhigh"]);
    await queue.markFinished(picked.id);

    const plain = await queue.create({ repo: repo.id, message: "as usual" });
    await waitFor(taskWith(queue, plain.id, "needs-review"));
    const plainArgs = (await received()).at(-1)!.args;
    expect(plainArgs).not.toContain("--model");
    expect(plainArgs).not.toContain("--effort");
  });

  it("a task's mode sets the CLI's mode: Auto keeps Settings, Plan plans, Ask is read-only (Claude and Cursor)", async () => {
    const { queue, repo, received } = await setup(["work_1-claude"]);
    const modeOf = (args: string[]) => args[args.indexOf("--permission-mode") + 1];
    for (const [mode, expected] of [
      ["auto", "settings"],
      ["plan", "plan"],
      ["ask", "plan"],
    ] as const) {
      const t = await queue.create({ repo: repo.id, message: `in ${mode}`, mode });
      expect(t.mode).toBe(mode);
      await waitFor(taskWith(queue, t.id, "needs-review"));
      const args = (await received()).at(-1)!.args;
      if (mode === "auto") expect(modeOf(args)).not.toBe("plan");
      else expect(modeOf(args)).toBe(expected);
      expect(args.includes("Edit")).toBe(mode === "ask");
      await queue.markFinished(t.id);
    }
    expect((await queue.create({ repo: repo.id, message: "default", draft: true })).mode).toBe("auto");

    const cursor = await setup(["work_2-cursor"]);
    for (const [mode, flag] of [
      ["plan", "plan"],
      ["ask", "ask"],
    ] as const) {
      const t = await cursor.queue.create({ repo: cursor.repo.id, message: `in ${mode}`, mode });
      await waitFor(taskWith(cursor.queue, t.id, "needs-review"));
      const args = (await cursor.received()).at(-1)!.args;
      expect(args[args.indexOf("--mode") + 1]).toBe(flag);
      expect(args).not.toContain("--force");
      await cursor.queue.markFinished(t.id);
    }
    expect(CreateTaskRequest.safeParse({ repo: "r", message: "x", mode: "yolo" }).success).toBe(false);
  });

  it("asks without a repository: on the picked subscription, read-only, in an empty folder, nothing but the base prompt and message", async () => {
    const { dir, queue, stores, received } = await setup(["work_1-claude"]);
    const askDir = join(dir, "ask");
    process.env.SLAVES_ASK_DIR = askDir;
    try {
      // There's no chain to fall back on: the subscription must be picked.
      await expect(queue.create({ repo: NO_REPO, message: "what is a monad?" })).rejects.toThrow(/Pick the subscription/);
      // A remote subscription only serves repos on its own host: it can't take a task with no repository.
      await stores.accounts.update((f) => {
        const a = f.accounts.find((x) => x.id === "work_1-claude");
        if (a) f.accounts.push({ ...a, id: "dev-claude", label: "dev", host: "dev" });
      });
      await expect(queue.create({ repo: NO_REPO, message: "what is a monad?", accountOverride: "dev-claude" })).rejects.toMatchObject({ status: 400 });
      await expect(queue.create({ repo: NO_REPO, message: "what is a monad?", accountOverride: "dev-claude", draft: true })).rejects.toThrow(/local subscription/);
      // Whatever mode is asked for, it's Ask; other repos and repo prompts are dropped.
      const t = await queue.create({ repo: NO_REPO, message: "what is a monad?", accountOverride: "personal-claude", mode: "auto", repoPromptIds: ["x"], extraRepos: ["nope"] });
      expect(t).toMatchObject({ repo: NO_REPO, mode: "ask", extraRepos: [], repoPromptIds: [] });
      const done = await waitFor(taskWith(queue, t.id, "needs-review"));
      expect(done.currentAccount).toBe("personal-claude");
      expect(done.checkout).toBeNull();
      const call = (await received()).at(-1)!;
      expect(call.label).toBe("personal-claude");
      expect(realpathSync(call.cwd)).toBe(realpathSync(askDir));
      expect(call.prompt).toBe("GLOBAL RULES\n\nwhat is a monad?");
      expect(call.args[call.args.indexOf("--permission-mode") + 1]).toBe("plan");
      expect(call.args).toContain("Edit");
      const started = (await stores.activity.forTask(t.id)).find((e) => e.event === "started");
      expect(started?.data?.prompt).toBe("GLOBAL RULES\n\nwhat is a monad?");
      await expect(queue.diff(t.id)).rejects.toThrow(/no repository/);

      // A reply stays Ask, even when another mode is picked.
      await queue.reply(t.id, "and a functor?", [], [], "auto");
      const replied = await waitFor(async () => {
        const x = (await queue.list()).find((q) => q.id === t.id);
        return x?.status === "needs-review" && x.replies.length === 1 && x;
      });
      expect(replied.mode).toBe("ask");
      const replyArgs = (await received()).at(-1)!.args;
      expect(replyArgs[replyArgs.indexOf("--permission-mode") + 1]).toBe("plan");
    } finally {
      delete process.env.SLAVES_ASK_DIR;
    }
  });

  it("retries a scheduler pass that threw, so a pending task still starts with nothing else waking the queue", async () => {
    const { queue, stores, repo } = await setup(undefined, undefined, 50);
    // queue.json briefly unreadable (a sync client holding it on Windows): the scheduler's first read fails.
    const read = stores.queue.read.bind(stores.queue);
    let failures = 0;
    stores.queue.read = () => {
      if (failures === 0 && new Error().stack?.includes("schedule")) {
        failures += 1;
        return Promise.reject(Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }));
      }
      return read();
    };
    const created = await queue.create({ repo: repo.id, message: "after a hiccup" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(failures).toBe(1);
  });

  it("refuses a model that could be read as a flag", () => {
    expect(CreateTaskRequest.safeParse({ repo: "r", message: "x", model: "--dangerously-skip-permissions" }).success).toBe(false);
    expect(CreateTaskRequest.safeParse({ repo: "r", message: "x", model: "claude-opus-4-8[1m]", effort: "max" }).success).toBe(true);
    expect(CreateTaskRequest.safeParse({ repo: "r", message: "x", effort: "extreme" }).success).toBe(false);
  });

  it("falls back to the next account on a usage limit; Cursor gets the same full prompt", async () => {
    const { queue, stores, accounts, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "LIMIT:work_1-claude please" });

    const done = await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(done.currentAccount).toBe("work_2-cursor");
    expect(done.fallbacks).toBe(0); // reset once a run finishes
    const calls = await received();
    expect(calls.map((c) => `${c.cli}:${c.label}`)).toEqual(["claude:work_1-claude", "cursor:work_2-cursor"]);
    expect(calls.every((c) => c.prompt === FULL("LIMIT:work_1-claude please"))).toBe(true);
    // Cursor gets it on stdin, never as an argument (command-line size caps, process list).
    expect(calls[1]!.args.some((a) => a.includes("LIMIT:work_1-claude"))).toBe(false);

    // Nothing was reset between accounts; no branch was made.
    expect(sh(repo.path, "status", "--porcelain")).toContain("out-work_2-cursor.txt");
    expect(head(repo.path)).toBe("main");
    expect(aiBranches(repo.path)).toBe("");

    expect((await accounts.list()).find((a) => a.id === "work_1-claude")?.status).toBe("limited");
    const history = await stores.activity.forTask(created.id);
    expect(history.find((e) => e.event === "fallback")?.detail).toBe("work_1-claude hit usage limit, retrying on work_2-cursor");
  });

  it("counts limit fallbacks and stops re-queueing a task once every account had two goes", async () => {
    const { queue, stores, accounts, repo } = await setup(["work_1-claude"]);
    const created = await queue.create({ repo: repo.id, message: "LIMIT:work_1-claude go" });
    // The only account is limited: the task waits, one fallback counted.
    const waiting = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "pending" && t.fallbacks === 1 ? t : undefined;
    });
    expect(waiting.currentAccount).toBeNull();

    // Its cooldown is over and it hits the "limit" again: that's the cap, so it fails instead of waiting again.
    await accounts.clearLimit("work_1-claude");
    await queue.init();
    await waitFor(async () => (await queue.list()).length === 0);
    const entry = (await stores.activity.forTask(created.id)).find((e) => e.event === "failed");
    expect(entry?.detail).toMatch(/^Stopped after 2 runs that ended on a usage limit \(last: work_1-claude, /);
  });

  it("a draft sits in the queue and never runs; queueing it replaces it with a real task", async () => {
    const { queue, repo, received } = await setup();
    const draft = await queue.create({ repo: repo.id, message: "draft me", repoPromptIds: [], draft: true });
    expect(draft.status).toBe("draft");
    await new Promise((r) => setTimeout(r, 300));
    expect((await queue.list()).map((t) => [t.id, t.status])).toEqual([[draft.id, "draft"]]);
    expect(await received()).toEqual([]);

    // Saving it again keeps its place and stays a draft.
    const again = await queue.create({ repo: repo.id, message: "draft me v2", draft: true, replacesDraft: draft.id });
    expect((await queue.list()).map((t) => [t.id, t.status])).toEqual([[again.id, "draft"]]);

    const task = await queue.create({ repo: repo.id, message: "run me", replacesDraft: again.id });
    await waitFor(taskWith(queue, task.id, "needs-review"));
    expect((await queue.list()).map((t) => t.id)).toEqual([task.id]);
    expect((await received()).map((r) => r.prompt)).toEqual([FULL("run me")]);
    await expect(queue.create({ repo: repo.id, message: "x", replacesDraft: task.id })).rejects.toThrow(/not a draft/);
  });

  it("queues a draft from its row as it was saved, at the back of the queue", async () => {
    const { queue, repo, received } = await setup();
    const draft = await queue.create({ repo: repo.id, message: "queue me as is", repoPromptIds: [], model: "opus", draft: true });
    const ahead = await queue.create({ repo: repo.id, message: "also a draft", draft: true });
    const task = await queue.queueDraft(draft.id);
    expect(task).toMatchObject({ status: "pending", message: "queue me as is", repo: repo.id, repoPromptIds: [], model: "opus", mode: "auto" });
    await waitFor(taskWith(queue, task.id, "needs-review"));
    expect((await queue.list()).map((t) => t.id)).toEqual([ahead.id, task.id]);
    expect((await received()).map((r) => r.prompt)).toEqual(["GLOBAL RULES\n\nqueue me as is"]);
    await expect(queue.queueDraft(task.id)).rejects.toThrow(/not a draft/);
  });

  it("takes a task back to the composer as a draft in its place, stopping a running one first", async () => {
    const { queue, repo, stores } = await setup();
    const running = await queue.create({ repo: repo.id, message: "SLOW sent too ear", model: "opus", mode: "plan" });
    const pending = await queue.create({ repo: repo.id, message: "also not finish", repoPromptIds: [] });
    const last = await queue.create({ repo: repo.id, message: "SLOW stays" });
    await waitFor(async () => queue.replay(running.id).events.length > 0);

    const draft = await queue.editAsDraft(pending.id);
    expect(draft).toMatchObject({ status: "draft", message: "also not finish", repo: repo.id, repoPromptIds: [] });
    const stopped = await queue.editAsDraft(running.id);
    expect(stopped).toMatchObject({ status: "draft", message: "SLOW sent too ear", model: "opus", mode: "plan", session: null });
    expect((await queue.list()).map((t) => t.id)).toEqual([stopped.id, draft.id, last.id]);
    expect(await queue.editAsDraft(draft.id)).toMatchObject({ id: draft.id, status: "draft" });

    const outcomes = Object.fromEntries((await queue.history()).map((h) => [h.taskId, h.outcome]));
    expect(outcomes).toMatchObject({ [running.id]: "discarded", [pending.id]: "discarded" });
    expect((await stores.activity.forTask(running.id)).at(-1)?.detail).toContain("Stopped and taken back to the composer");
    await queue.discard(last.id);
  });

  it("discarding a draft leaves nothing in history", async () => {
    const { queue, repo } = await setup();
    const draft = await queue.create({ repo: repo.id, message: "never mind", draft: true });
    await queue.discard(draft.id);
    expect(await queue.list()).toEqual([]);
    expect((await queue.history()).some((h) => h.taskId === draft.id)).toBe(false);
  });

  it("removes a failed task, keeps it in history", async () => {
    const { queue, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "FAIL now" });
    await waitFor(async () => (await queue.list()).length === 0);
    expect((await queue.history())[0]).toMatchObject({ taskId: created.id, outcome: "failed" });
    expect(aiBranches(repo.path)).toBe("");
    expect(head(repo.path)).toBe("main");
  });

  it("cancelling a running task leaves it interrupted, on your branch", async () => {
    const { queue, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "SLOW job" });
    await waitFor(async () => queue.replay(created.id).events.length > 0);
    expect(head(repo.path)).toBe("main");
    await queue.cancel(created.id);
    await waitFor(taskWith(queue, created.id, "interrupted"));
    expect(head(repo.path)).toBe("main");
    expect(aiBranches(repo.path)).toBe("");
  });

  it("Stop closes a tool call it cut off, so no spinner is left and a reply isn't stuck behind it", async () => {
    const { queue, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "TOOL-HANG job" });
    await waitFor(async () => queue.replay(created.id).events.some((e) => e.kind === "tool-start"));
    await queue.cancel(created.id);
    await waitFor(taskWith(queue, created.id, "interrupted"));
    const events = queue.replay(created.id).events;
    const start = events.find((e) => e.kind === "tool-start");
    expect(start).toMatchObject({ callId: "hang1", tool: "Bash" });
    expect(events.filter((e) => e.kind === "tool-end")).toEqual([{ kind: "tool-end", callId: "hang1", ok: false, summary: "stopped" }]);
  });

  it("refuses to delete an account while a task runs on it, and allows it once the task stopped", async () => {
    const { queue, accounts, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "SLOW job" });
    await waitFor(async () => queue.replay(created.id).events.length > 0);
    const account = (await queue.list()).find((t) => t.id === created.id)?.currentAccount as string;
    expect(queue.taskUsingAccount(account)).toBe(created.id);

    await expect(accounts.remove(account)).rejects.toMatchObject({ status: 409 });
    expect((await accounts.listRaw()).some((a) => a.id === account)).toBe(true);
    expect(existsSync(accounts.configDirOf(await accounts.get(account)) as string)).toBe(true);

    await queue.cancel(created.id);
    await waitFor(taskWith(queue, created.id, "interrupted"));
    expect(queue.taskUsingAccount(account)).toBeNull();
    await accounts.remove(account);
    expect((await accounts.listRaw()).some((a) => a.id === account)).toBe(false);
  });

  it("an interrupted task (first run or reply) can still get a follow-up in the same session", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "SLOW first" });
    const inits = () => queue.replay(created.id).events.filter((e) => e.kind === "init").length;
    await waitFor(async () => inits() === 1);
    await queue.cancel(created.id);
    const stopped = await waitFor(taskWith(queue, created.id, "interrupted"));
    expect(stopped.session?.sessionId).toBeTruthy();

    await queue.reply(created.id, "SLOW keep going");
    await waitFor(async () => inits() === 2);
    await queue.cancel(created.id);
    await waitFor(taskWith(queue, created.id, "interrupted"));

    await queue.reply(created.id, "follow-up");
    const done = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null ? t : null;
    });
    expect(done.session?.sessionId).toBe(stopped.session?.sessionId);
    expect(done.replies.map((r) => r.message)).toEqual(["SLOW keep going", "follow-up"]);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("SLOW first"), "SLOW keep going", "follow-up"]);
  });

  it("a pinned task takes a reply and stays pinned", async () => {
    const { queue, repo, received } = await setup();
    const task = await queue.create({ repo: repo.id, message: "keep me" });
    await waitFor(taskWith(queue, task.id, "needs-review"));
    await queue.setPinned(task.id, true);
    await queue.reply(task.id, "one more thing");
    const done = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === task.id);
      return t?.status === "needs-review" && t.replies.length === 1 && t.pendingReply === null ? t : null;
    });
    expect(done.pinned).toBe(true);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("keep me"), "one more thing"]);
    expect((await received()).at(-1)?.args).toContain("--resume");
  });

  it("a reply to a running task waits for the run, then resumes its session; one at a time", async () => {
    const { dir, queue, repo, received } = await setup();
    const hold = join(dir, "hold-running-reply");
    process.env.FAKE_HOLD_FILE = hold;
    const task = await queue.create({ repo: repo.id, message: "HOLD first" });
    await waitFor(taskWith(queue, task.id, "running"));
    await queue.reply(task.id, "after that, the tests");
    const running = (await queue.list()).find((t) => t.id === task.id);
    expect(running?.status).toBe("running");
    expect(running?.waitingReply?.message).toBe("after that, the tests");
    expect(running?.replies).toEqual([]);
    await expect(queue.reply(task.id, "and another")).rejects.toThrow("A reply is already queued for this task.");
    await expect(queue.editAsDraft(task.id)).rejects.toThrow();

    await writeFile(hold, "");
    const done = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === task.id);
      return t?.status === "needs-review" && t.replies.length === 1 && t.pendingReply === null ? t : null;
    });
    expect(done.waitingReply).toBeUndefined();
    expect(done.replies.map((r) => r.message)).toEqual(["after that, the tests"]);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("HOLD first"), "after that, the tests"]);
    expect((await received()).at(-1)?.args).toContain("--resume");
    const events = (await queue.activityForView(task.id)).map((e) => e.event);
    expect(events.filter((e) => e === "reply")).toHaveLength(1);
    expect(events.indexOf("reply")).toBeGreaterThan(events.indexOf("finished"));
  });

  it("a reply to a task that hasn't run waits for its first run", async () => {
    const { queue, repo, received } = await setup();
    await queue.setPaused(true);
    const task = await queue.create({ repo: repo.id, message: "first" });
    await queue.reply(task.id, "then this");
    expect((await queue.list()).find((t) => t.id === task.id)).toMatchObject({ status: "pending", pendingReply: null, waitingReply: { message: "then this" } });
    await queue.setPaused(false);
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === task.id);
      return t?.status === "needs-review" && t.replies.length === 1 && t.pendingReply === null ? t : null;
    });
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("first"), "then this"]);
  });

  it("stopping a run with a waiting reply sends the reply at once; a waiting reply can be cancelled", async () => {
    const { queue, repo, received } = await setup();
    const task = await queue.create({ repo: repo.id, message: "SLOW first" });
    const inits = () => queue.replay(task.id).events.filter((e) => e.kind === "init").length;
    await waitFor(async () => inits() === 1);
    await queue.reply(task.id, "dropped");
    await queue.cancelReply(task.id);
    expect((await queue.list()).find((t) => t.id === task.id)).toMatchObject({ status: "running" });
    expect((await queue.list()).find((t) => t.id === task.id)?.waitingReply).toBeUndefined();
    await expect(queue.cancelReply(task.id)).rejects.toThrow("This task has no queued reply.");

    await queue.reply(task.id, "do this instead");
    await queue.cancel(task.id);
    const done = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === task.id);
      return t?.status === "needs-review" && t.replies.length === 1 && t.pendingReply === null ? t : null;
    });
    expect(done.replies.map((r) => r.message)).toEqual(["do this instead"]);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("SLOW first"), "do this instead"]);
  });

  it("two quick replies: only the first is queued, the second is refused", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "first" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const results = await Promise.allSettled([queue.reply(created.id, "reply one"), queue.reply(created.id, "reply two")]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const done = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null && t.replies.length > 0 ? t : null;
    });
    expect(done.replies).toHaveLength(1);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("first"), done.replies[0]!.message]);
  });

  it("a starting task holds its repo, and is never spawned if it's discarded before its process attaches", async () => {
    const { queue, stores, repo, received } = await setup();
    const adapter = (queue as any).deps.adapters["claude-code"];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const prepare = adapter.prepare?.bind(adapter);
    adapter.prepare = async (...args: unknown[]) => {
      await gate;
      return prepare?.(...args);
    };
    const created = await queue.create({ repo: repo.id, message: "slow start" });
    await waitFor(taskWith(queue, created.id, "running"));
    // Marked running, no process yet: graph actions must already see the repo as busy.
    expect(queue.busyRepoIds().has(repo.id)).toBe(true);

    // Gone from the queue while starting (discard gives up waiting after 15 s).
    await stores.queue.update((q) => {
      q.tasks = q.tasks.filter((t) => t.id !== created.id);
    });
    release();
    await waitFor(async () => !queue.busyRepoIds().has(repo.id));
    await new Promise((r) => setTimeout(r, 300));
    expect(await received()).toEqual([]);
    expect((queue as any).live.size).toBe(0);
  });

  /** Two repos, a task in review on each and a reply queued on both; the first start is held at `prepare`. */
  async function twoQueuedReplies() {
    const ctx = await setup();
    const { queue, repos, stores, dir } = ctx;
    await stores.settings.update((s) => {
      s.maxParallelTasks = 4;
    });
    const second = await repos.register(await makeRepo(dir, "other-repo"));
    await repos.update(second.id, { accountChain: ["work_1-claude"] });
    const p = await queue.create({ repo: ctx.repo.id, message: "task P" });
    await waitFor(taskWith(queue, p.id, "needs-review"));
    const q = await queue.create({ repo: second.id, message: "task Q" });
    await waitFor(taskWith(queue, q.id, "needs-review"));

    // Both replies queued while nothing may start, so one scheduler pass picks up both.
    let locked: string | null = "locked";
    queue.useMachineLock(() => locked);
    await queue.reply(p.id, "REPLY-P");
    await queue.reply(q.id, "REPLY-Q");
    const adapter = (queue as any).deps.adapters["claude-code"];
    const prepare = adapter.prepare?.bind(adapter);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let held = false;
    let reached!: () => void;
    const atGate = new Promise<void>((r) => (reached = r));
    adapter.prepare = async (...args: unknown[]) => {
      if (!held) {
        held = true;
        reached();
        await gate;
      }
      return prepare?.(...args);
    };
    locked = null;
    void queue.tick();
    await atGate; // P is starting; Q is next in this pass, read from its snapshot
    return { ...ctx, p, q, release };
  }

  it("a queued reply cancelled while an earlier task of the same pass starts is never sent", async () => {
    const { queue, received, p, q, release } = await twoQueuedReplies();
    await queue.cancel(q.id);
    release();
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === p.id);
      return t?.status === "needs-review" && t.pendingReply === null ? t : null;
    });
    await new Promise((r) => setTimeout(r, 300));
    const prompts = (await received()).map((c) => c.prompt);
    expect(prompts).toEqual([FULL("task P"), "GLOBAL RULES\n\ntask Q", "REPLY-P"]);
    const after = (await queue.list()).find((t) => t.id === q.id);
    expect(after?.status).toBe("needs-review");
    expect(after?.pendingReply).toBeNull();
    expect(after?.replies).toEqual([]);
  });

  it("cancel then a new reply in that window sends the new text only", async () => {
    const { queue, received, p, q, release } = await twoQueuedReplies();
    await queue.cancel(q.id);
    await queue.reply(q.id, "REPLY-Q2");
    release();
    const done = await waitFor(async () => {
      const ts = await queue.list();
      const tp = ts.find((x) => x.id === p.id);
      const tq = ts.find((x) => x.id === q.id);
      return tp?.status === "needs-review" && tp.pendingReply === null && tq?.status === "needs-review" && tq.pendingReply === null ? tq : null;
    });
    const prompts = (await received()).map((c) => c.prompt);
    expect(prompts.slice(0, 2)).toEqual([FULL("task P"), "GLOBAL RULES\n\ntask Q"]);
    expect(prompts.slice(2).sort()).toEqual(["REPLY-P", "REPLY-Q2"]);
    expect(done.replies.map((r) => r.message)).toEqual(["REPLY-Q2"]);
  });

  it("waits for a commit-graph action in the repo before starting a task there", async () => {
    const { queue, repo, received } = await setup();
    let acting = true;
    queue.useRepoActionLock((id) => acting && id === repo.id);
    const created = await queue.create({ repo: repo.id, message: "after the pull" });
    const waiting = await waitFor(async () => (await queue.list()).find((t) => t.id === created.id && t.waitingNote));
    expect(waiting.status).toBe("pending");
    expect(waiting.waitingNote).toMatch(/git action/);
    expect(await received()).toEqual([]);

    acting = false;
    await queue.tick();
    await waitFor(taskWith(queue, created.id, "needs-review"));
  });

  it("a reply from History puts the task back on the queue and resumes its session", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "first", mode: "plan" });
    const first = await waitFor(taskWith(queue, created.id, "needs-review"));
    await queue.markFinished(created.id);
    expect((await queue.history()).map((h) => h.taskId)).toContain(created.id);

    await queue.reply(created.id, "one more thing", [], [], "auto");
    const back = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null ? t : null;
    });
    expect(back.title).toBe("first");
    expect(back.message).toBe("first");
    expect(back.mode).toBe("auto");
    expect(back.session?.sessionId).toBe(first.session?.sessionId);
    expect(back.checkout).toEqual(first.checkout);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("first"), "one more thing"]);
    expect((await received()).at(-1)?.args).toContain("--resume");
    // Back in the queue, so not in History until it ends again; the view keeps the first run's output.
    expect((await queue.history()).map((h) => h.taskId)).not.toContain(created.id);
    const users = queue.replay(created.id).events.filter((e) => e.kind === "user");
    expect(users.map((e) => (e.kind === "user" ? e.text : ""))).toEqual(["first", "one more thing"]);
    await expect(queue.reply(created.id, "again")).resolves.toBeUndefined();
  });

  it("a cancelled reply and Back to queue leave the task in the mode of its last run", async () => {
    const { queue, repo, stores } = await setup();
    const created = await queue.create({ repo: repo.id, message: "plan it", mode: "plan" });
    const get = async () => (await queue.list()).find((t) => t.id === created.id);
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect((await stores.activity.forTask(created.id)).find((e) => e.event === "finished")?.detail).toContain("Answered.");
    await queue.reply(created.id, "go ahead", [], [], "auto");
    await waitFor(async () => (await get())?.status === "needs-review" && (await get())?.pendingReply === null);

    let acting = true;
    queue.useRepoActionLock(() => acting); // the reply stays queued
    await queue.reply(created.id, "what changed?", [], [], "ask");
    expect((await get())?.mode).toBe("ask");
    await queue.cancelReply(created.id);
    expect(await get()).toMatchObject({ status: "needs-review", mode: "auto" });
    acting = false;

    await queue.markFinished(created.id);
    await queue.restore(created.id);
    expect(await get()).toMatchObject({ status: "needs-review", mode: "auto" });
  });

  it("a reply to a History task with no recorded session queues it again as a new session", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "FAIL first" });
    await waitFor(async () => (await queue.history()).find((h) => h.taskId === created.id && h.outcome === "failed"));
    await queue.reply(created.id, "try this instead");
    const back = await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(back.message).toBe("try this instead");
    expect(back.replies).toEqual([]);
    expect((await received()).at(-1)?.prompt).toBe(FULL("try this instead"));
    expect((await received()).at(-1)?.args).not.toContain("--resume");
  });

  it("Back to queue puts a finished task back waiting for review, without running it", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "first" });
    const first = await waitFor(taskWith(queue, created.id, "needs-review"));
    await queue.markFinished(created.id);
    await queue.restore(created.id);
    const back = (await queue.list()).find((t) => t.id === created.id);
    expect(back?.status).toBe("needs-review");
    expect(back?.session?.sessionId).toBe(first.session?.sessionId);
    expect(back?.checkout).toEqual(first.checkout);
    expect((await queue.history()).map((h) => h.taskId)).not.toContain(created.id);
    await queue.tick();
    expect(await received()).toHaveLength(1);
    await expect(queue.restore(created.id)).rejects.toThrow(/already back in the queue/);
    // It can be marked finished again, and goes back the same way a second time.
    await queue.markFinished(created.id);
    await queue.restore(created.id);
    expect((await queue.list()).find((t) => t.id === created.id)?.status).toBe("needs-review");
  });

  it("a GitHub-issue task keeps its source through Edit → queue, Back to queue and a History reply", async () => {
    const { queue, repo } = await setup();
    const source = { kind: "github-issue" as const, repo: "owner/repo", number: 81, url: "https://github.com/owner/repo/issues/81" };
    const finished: Task[] = [];
    queue.onTaskFinished(async (t) => {
      finished.push(t);
    });

    // Edit → composer → Queue.
    const original = await queue.create({ repo: repo.id, message: "SLOW fix the issue" }, { source });
    const draft = await queue.editAsDraft(original.id);
    expect(draft.source).toEqual(source);
    const edited = await queue.create({ repo: repo.id, message: "fix the issue", replacesDraft: draft.id });
    expect(edited.source).toEqual(source);
    await waitFor(taskWith(queue, edited.id, "needs-review"));
    await queue.markFinished(edited.id);
    await waitFor(async () => finished.length === 1);
    expect(finished[0]?.source).toEqual(source);

    // Back to queue from History.
    await queue.restore(edited.id);
    expect((await queue.list()).find((t) => t.id === edited.id)?.source).toEqual(source);
    await queue.markFinished(edited.id);
    await waitFor(async () => finished.length === 2);
    expect(finished[1]?.source).toEqual(source);

    // A reply from History.
    await queue.reply(edited.id, "one more thing");
    expect((await queue.list()).find((t) => t.id === edited.id)?.source).toEqual(source);
    await waitFor(taskWith(queue, edited.id, "needs-review"));
    await queue.markFinished(edited.id);
    await waitFor(async () => finished.length === 3);
    expect(finished[2]?.source).toEqual(source);
  });

  it("Back to queue brings a failed task back interrupted, so it can be retried", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "FAIL first" });
    await waitFor(async () => (await queue.history()).find((h) => h.taskId === created.id && h.outcome === "failed"));
    await queue.restore(created.id);
    expect((await queue.list()).find((t) => t.id === created.id)?.status).toBe("interrupted");
    expect(await received()).toHaveLength(1);
  });

  it("Back to queue keeps the files still around and refuses a files-only task whose files are all gone (#84)", async () => {
    const { queue, repo, attachments, stores, received } = await setup(["work_1-claude"]);
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    // Nothing runs: the only account is limited.
    const limit = () =>
      stores.accounts.update((f) => {
        const a = f.accounts.find((x) => x.id === "work_1-claude");
        if (a) {
          a.status = "limited";
          a.limitedUntil = new Date(Date.now() + 3_600_000).toISOString();
        }
      });
    await limit();

    // Only files, and they're released once it's cancelled: it can't come back with nothing to send.
    const lone = await attachments.save(png, "lone.png", "image/png");
    const filesOnly = await queue.create({ repo: repo.id, message: "", attachmentIds: [lone.id] });
    await queue.cancel(filesOnly.id);
    await waitFor(async () => !(await attachments.resolve([lone.id]).catch(() => null)));
    await expect(queue.restore(filesOnly.id)).rejects.toThrow(/no longer on this computer/);
    expect((await queue.list()).find((t) => t.id === filesOnly.id)).toBeUndefined();

    // Some still around (a saved prompt uses one): those come back, and the log says the others are gone.
    const kept = await attachments.save(png, "kept.png", "image/png");
    const gone = await attachments.save(png, "gone.png", "image/png");
    await queue.create({ repo: repo.id, message: "hold", attachmentIds: [kept.id] });
    const task = await queue.create({ repo: repo.id, message: "look at these", attachmentIds: [kept.id, gone.id] });
    await queue.cancel(task.id);
    await waitFor(async () => !(await attachments.resolve([gone.id]).catch(() => null)));
    await queue.restore(task.id);
    const back = (await queue.list()).find((t) => t.id === task.id);
    expect(back?.status).toBe("pending");
    expect(back?.attachments.map((a) => a.id)).toEqual([kept.id]);
    const restored = (await stores.activity.forTask(task.id)).find((e) => e.event === "restored");
    expect(restored?.detail).toMatch(/1 attached file is no longer on this computer/);
    expect(restored?.data?.missingAttachments).toBe(1);
    expect(await received()).toEqual([]);
  });

  it("cancelling a queued reply sent from History puts the task back in History as it ended (#84)", async () => {
    const { queue, repo, stores, received } = await setup(["work_1-claude"]);
    const created = await queue.create({ repo: repo.id, message: "first" });
    const first = await waitFor(taskWith(queue, created.id, "needs-review"));
    await queue.markFinished(created.id);
    await stores.accounts.update((f) => {
      const a = f.accounts.find((x) => x.id === "work_1-claude");
      if (a) {
        a.status = "limited";
        a.limitedUntil = new Date(Date.now() + 3_600_000).toISOString();
      }
    });

    await queue.reply(created.id, "more");
    expect((await queue.list()).find((t) => t.id === created.id)?.status).toBe("pending");
    await queue.cancel(created.id);
    expect((await queue.list()).find((t) => t.id === created.id)).toBeUndefined();
    const item = (await queue.history()).find((h) => h.taskId === created.id);
    expect(item?.outcome).toBe("done");
    const last = (await stores.activity.forTask(created.id)).at(-1);
    expect(last?.event).toBe("marked-finished");
    expect(last?.data?.session).toMatchObject({ sessionId: first.session?.sessionId });
    expect(await received()).toHaveLength(1);

    // Still in History as before: Back to queue and another reply work as they did.
    await queue.restore(created.id);
    expect((await queue.list()).find((t) => t.id === created.id)?.status).toBe("needs-review");
    await queue.markFinished(created.id);

    // A History reply that ran: cancelling a later queued reply keeps the task in the queue.
    await stores.accounts.update((f) => {
      const a = f.accounts.find((x) => x.id === "work_1-claude");
      if (a) {
        a.status = "available";
        a.limitedUntil = null;
      }
    });
    await queue.reply(created.id, "again");
    await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.pendingReply === null ? t : null;
    });
    expect((await queue.list()).find((t) => t.id === created.id)?.historyEnding).toBeUndefined();
  });

  it("a reply to a task that is neither queued nor in History is refused", async () => {
    const { queue } = await setup();
    await expect(queue.reply("task_9999_nope", "hello")).rejects.toThrow(/not in the queue or History/);
  });

  it("replies continue the same session, without re-sending base prompts", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "first" });
    const first = await waitFor(taskWith(queue, created.id, "needs-review"));
    await queue.reply(created.id, "now the follow-up");
    const second = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === created.id);
      return t?.status === "needs-review" && t.replies.length === 1 && t.pendingReply === null ? t : null;
    });
    expect(second.session?.sessionId).toBe(first.session?.sessionId);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("first"), "now the follow-up"]);
    // Your side shows in the live output, in order, right where each run started (never sent to the CLI).
    const events = queue.replay(created.id).events;
    expect(events.filter((e) => e.kind === "user")).toEqual([
      { kind: "user", text: "first", reply: false, attachments: [], prompts: ["Repo rules"], at: expect.any(String) },
      { kind: "user", text: "now the follow-up", reply: true, attachments: [], prompts: [], at: expect.any(String) },
    ]);
    // Each run's timer: started when you sent it, stopped when its run ended.
    expect(events.filter((e) => e.kind === "user" || e.kind === "run-end").map((e) => e.kind)).toEqual(["user", "run-end", "user", "run-end"]);
    const replyAt = events.findIndex((e) => e.kind === "user" && e.reply);
    expect(events.slice(0, replyAt).some((e) => e.kind === "message")).toBe(true);
    expect(events.slice(replyAt).some((e) => e.kind === "message")).toBe(true);
    expect(head(repo.path)).toBe("main");
    expect(sh(repo.path, "log", "--format=%s").trim()).toBe("init");
  });

  it("the agent's own commits use the committer the repo picked", async () => {
    const { queue, repos, repo, stores } = await setup();
    await stores.settings.update((s) => {
      s.committers = [
        { id: "work", name: "Work Person", email: "work@example.com", label: "Work" },
        // The label is app-only: git gets just the name and email.
        { id: "ralph", name: "Ralph Example", email: "ralph@example.com", label: "Personal" },
      ];
      s.defaultCommitterId = "work";
    });
    await repos.update(repo.id, { committerId: "ralph" });
    const created = await queue.create({ repo: repo.id, message: "COMMIT please" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(sh(repo.path, "log", "-1", "--format=%an <%ae>|%cn <%ce>").trim()).toBe(
      "Ralph Example <ralph@example.com>|Ralph Example <ralph@example.com>",
    );
    // The app commits nothing itself: what the agent didn't commit stays uncommitted.
    expect(sh(repo.path, "status", "--porcelain").trim()).toBe("?? leftover.txt");
  });

  it("a repo that picks no committer uses the default one", async () => {
    const { queue, repo, stores } = await setup();
    await stores.settings.update((s) => {
      s.committers = [{ id: "work", name: "Work Person", email: "work@example.com", label: null }];
      s.defaultCommitterId = "work";
    });
    const created = await queue.create({ repo: repo.id, message: "COMMIT please" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(sh(repo.path, "log", "-1", "--format=%an <%ae>|%cn <%ce>").trim()).toBe(
      "Work Person <work@example.com>|Work Person <work@example.com>",
    );
  });

  it("refuses a committer that isn't saved in settings", async () => {
    const { repos, repo } = await setup();
    await expect(repos.update(repo.id, { committerId: "nope" })).rejects.toThrow(/no longer exists/);
  });

  it("moves old per-repo committer fields into settings' committers", async () => {
    const { repos, repo, stores } = await setup();
    await stores.repos.update((f) => {
      const r = f.repos.find((x) => x.id === repo.id)!;
      r.committerName = "Old Name";
      r.committerEmail = "old@example.com";
    });
    await repos.migrateCommitters();
    const { committers } = await stores.settings.read();
    expect(committers).toEqual([{ id: expect.any(String), name: "Old Name", email: "old@example.com", label: null }]);
    const migrated = await repos.get(repo.id);
    expect(migrated.committerId).toBe(committers[0]!.id);
    expect(migrated.committerName).toBeNull();
    expect(migrated.committerEmail).toBeNull();
  });

  it("renames a repo in the app only; blank goes back to the folder name", async () => {
    const { repos, repo } = await setup();
    const renamed = await repos.update(repo.id, { name: "  Client A mobile " });
    expect(renamed.name).toBe("Client A mobile");
    expect(renamed.id).toBe(repo.id);
    expect(renamed.path).toBe(repo.path);
    const reset = await repos.update(repo.id, { name: "" });
    expect(reset.name).toBe(basename(repo.path));
  });

  it("labels a repo: trimmed, deduped ignoring case, blanks dropped; new repos have none", async () => {
    const { repos, repo } = await setup();
    expect(repo.labels).toEqual([]);
    const labelled = await repos.update(repo.id, { labels: [" Company ", "company", "", "client  A"] });
    expect(labelled.labels).toEqual(["Company", "client A"]);
    expect((await repos.get(repo.id)).labels).toEqual(["Company", "client A"]);
    expect((await repos.update(repo.id, { labels: [] })).labels).toEqual([]);
  });

  it("colours a label for every repo, matched ignoring case; gray clears it", async () => {
    const { repos } = await setup();
    expect(await repos.labelColors()).toEqual({});
    expect(await repos.setLabelColor(" Company ", "blue")).toEqual({ company: "blue" });
    expect(await repos.setLabelColor("client  A", "green")).toEqual({ company: "blue", "client a": "green" });
    expect(await repos.setLabelColor("COMPANY", "gray")).toEqual({ "client a": "green" });
    expect(await repos.setLabelColor("client a", null)).toEqual({});
    await expect(repos.setLabelColor("  ", "blue")).rejects.toThrow("Label is empty.");
  });

  it("runs only one task per repo at a time", async () => {
    const { queue, repo } = await setup();
    const a = await queue.create({ repo: repo.id, message: "SLOW one" });
    const b = await queue.create({ repo: repo.id, message: "two" });
    await waitFor(taskWith(queue, a.id, "running"));
    const waiting = await waitFor(async () => (await queue.list()).find((t) => t.id === b.id && t.waitingNote));
    expect(waiting.waitingNote).toContain("other task on this repo");
    await waitFor(async () => queue.replay(a.id).events.length > 0);
    await queue.cancel(a.id);
    await waitFor(taskWith(queue, a.id, "interrupted"));
    await waitFor(taskWith(queue, b.id, "needs-review"));
    expect(head(repo.path)).toBe("main");
  });

  it("a task going to review frees its repo: the next queued task starts right away", async () => {
    const { queue, repo } = await setup();
    const a = await queue.create({ repo: repo.id, message: "one" });
    const b = await queue.create({ repo: repo.id, message: "two" });
    const c = await queue.create({ repo: repo.id, message: "three" });
    await waitFor(taskWith(queue, a.id, "needs-review"));
    await waitFor(taskWith(queue, b.id, "needs-review"));
    await waitFor(taskWith(queue, c.id, "needs-review"));
    // A reply on a task in review queues behind nothing: it runs too.
    await queue.reply(a.id, "more");
    await waitFor(async () => (await queue.list()).find((t) => t.id === a.id && t.status === "needs-review" && !t.pendingReply));
  });

  it("tasks running when the server stopped come back interrupted; the repo is left as it is", async () => {
    const { stores, queue, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "SLOW crash" });
    await waitFor(async () => queue.replay(created.id).events.length > 0);
    await queue.shutdown();
    await waitFor(taskWith(queue, created.id, "interrupted"));
    await writeFile(join(repo.path, "half-done.txt"), "partial\n");
    await stores.queue.update((q) => {
      q.tasks[0]!.status = "running";
    });
    const fresh = new QueueService({ ...(queue as any).deps });
    await fresh.init();
    expect((await fresh.list())[0]?.status).toBe("interrupted");
    expect(head(repo.path)).toBe("main");
    expect(sh(repo.path, "status", "--porcelain").trim()).toBe("?? half-done.txt");
  });

  it("tasks stopped by Update and restart run again on the next start", async () => {
    const { queue, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "SLOW resume me" });
    await waitFor(async () => queue.replay(created.id).events.length > 0);
    await queue.shutdown({ resume: true });
    await waitFor(taskWith(queue, created.id, "interrupted"));
    expect((await queue.list())[0]?.resumeOnStart).toBe(true);
    const fresh = new QueueService({ ...(queue as any).deps });
    await fresh.init();
    await waitFor(async () => (await fresh.list()).find((t) => t.id === created.id && t.status !== "pending" && t.status !== "interrupted"));
    const task = (await fresh.list()).find((t) => t.id === created.id);
    expect(["running", "needs-review"]).toContain(task?.status);
    expect(task?.resumeOnStart).toBe(false);
    await fresh.shutdown();
  });

  it("quitting with a backlog starts no queued task: no CLI is left running after shutdown", async () => {
    const { queue, repo, received } = await setup();
    const running = await queue.create({ repo: repo.id, message: "SLOW first job" });
    const queued = await queue.create({ repo: repo.id, message: "second job" });
    // Wait until the CLI has really read its prompt: the run's first event can come before that,
    // and a shutdown then would stop it before it logs what it received.
    await waitFor(async () => (await received()).length > 0);
    await queue.shutdown({ resume: true });
    const after = await queue.list();
    expect(after.find((t) => t.id === running.id)?.status).toBe("interrupted");
    expect(after.find((t) => t.id === running.id)?.resumeOnStart).toBe(true);
    expect(after.find((t) => t.id === queued.id)?.status).toBe("pending");
    // Nothing slips through late either.
    await new Promise((r) => setTimeout(r, 500));
    expect((await received()).map((r) => r.prompt)).toEqual([FULL("SLOW first job")]);
    expect((await queue.list()).find((t) => t.id === queued.id)?.status).toBe("pending");
    await queue.tick();
    expect(await received()).toHaveLength(1);
  });

  it("a task still starting when the app quits never spawns and waits in the queue", async () => {
    const { queue, repo, received } = await setup();
    const created = await queue.create({ repo: repo.id, message: "just queued" });
    // create() kicks the scheduler; shut down before its run attaches.
    await queue.shutdown();
    await new Promise((r) => setTimeout(r, 300));
    const task = (await queue.list()).find((t) => t.id === created.id);
    if ((await received()).length === 0) expect(task?.status).toBe("pending");
    else expect(["interrupted", "needs-review"]).toContain(task?.status); // it had already spawned: it was stopped
    expect(task?.status).not.toBe("running");
  });

  it("discards tasks in any state, stopping a running one first", async () => {
    const { queue, repo, stores } = await setup();
    const running = await queue.create({ repo: repo.id, message: "SLOW long job" });
    const pending = await queue.create({ repo: repo.id, message: "never started" });
    await waitFor(async () => queue.replay(running.id).events.length > 0);

    await queue.discard(pending.id);
    await queue.discard(running.id);

    expect(await queue.list()).toEqual([]);
    expect(aiBranches(repo.path)).toBe("");
    expect(head(repo.path)).toBe("main");
    const outcomes = Object.fromEntries((await queue.history()).map((h) => [h.taskId, h.outcome]));
    expect(outcomes).toEqual({ [running.id]: "discarded", [pending.id]: "discarded" });
    const all = await queue.history();
    const repos = [{ id: repo.id, count: 2 }];
    const first = await queue.historyPage(0, 1);
    expect(first).toEqual({ items: [all[0]], total: 2, nextOffset: 1, repos });
    expect(await queue.historyPage(1, 1)).toEqual({ items: [all[1]], total: 2, nextOffset: null, repos });
    expect(await queue.historyPage(5, 10)).toEqual({ items: [], total: 2, nextOffset: null, repos });
    expect(await queue.historyPage(0, 10, "NEVER started")).toEqual({
      items: [all.find((h) => h.taskId === pending.id)],
      total: 1,
      nextOffset: null,
      repos,
    });
    expect((await queue.historyPage(0, 10, "no such words")).total).toBe(0);
    expect((await queue.historyPage(0, 10, "never", [repo.id])).total).toBe(1);
    expect(await queue.historyPage(0, 10, "", ["other"])).toEqual({ items: [], total: 0, nextOffset: null, repos });
    expect((await stores.activity.forTask(running.id)).at(-1)?.detail).toContain("Stopped and discarded");
  });

  it("keeps an ended task's live output and diff for History", async () => {
    const { queue, repo } = await setup();
    const created = await queue.create({ repo: repo.id, message: "COMMIT real work" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    await queue.reply(created.id, "one more thing");
    await waitFor(async () => (await queue.list()).find((t) => t.id === created.id && t.status === "needs-review" && t.replies.length === 1));
    await queue.markFinished(created.id);
    // The run's buffer is gone: the output is rebuilt from the activity log.
    expect(queue.replay(created.id).events).toEqual([]);
    const { events } = await queue.replayForView(created.id);
    const sent = events.filter((e) => e.kind === "user");
    expect(sent).toMatchObject([
      { text: "COMMIT real work", reply: false },
      { text: "one more thing", reply: true },
    ]);
    expect(events.some((e) => e.kind === "message")).toBe(true);
    // The diff still shows what changed since the task first ran.
    const diff = await queue.diff(created.id);
    expect(diff.ref).toBe("main");
    expect(diff.patch).toContain("out-work_1-claude.txt");
    await expect(queue.diff("task_9999_nope")).rejects.toThrow("not in the queue or History");
  });

  it("marks a reviewed task finished without touching the repo", async () => {
    const { queue, repo, stores } = await setup();
    const created = await queue.create({ repo: repo.id, message: "COMMIT real work" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    const before = sh(repo.path, "log", "--all", "--format=%H %D");
    await queue.markFinished(created.id);
    expect(await queue.list()).toEqual([]);
    expect(sh(repo.path, "log", "--all", "--format=%H %D")).toBe(before);
    expect(sh(repo.path, "status", "--porcelain").trim()).toBe("?? leftover.txt");
    expect((await queue.history())[0]).toMatchObject({ taskId: created.id, outcome: "done" });
    expect((await stores.activity.forTask(created.id)).at(-1)?.detail).toBe("Marked finished.");

    const pending = await queue.create({ repo: repo.id, message: "SLOW still going" });
    await expect(queue.markFinished(pending.id)).rejects.toThrow("only a task waiting for review");
    await queue.discard(pending.id);
  });

  it("cross-repo tasks open the other repos as they are and send their ticked prompts", async () => {
    const { dir, queue, repos, repo, received, stores } = await setup();
    const other = await repos.register(await makeRepo(dir, "other-repo"));
    const otherPrompts = await repos.prompts(other.id);
    await otherPrompts.create("Other rules", "OTHER RULES: branch off develop yourself", { default: true });
    await otherPrompts.create("Unused", "NOT SENT");
    // Your checkout there: on your own branch, with uncommitted edits. The app must not touch any of it.
    sh(other.path, "checkout", "-q", "-b", "feature/mine");
    await writeFile(join(other.path, "README.md"), "my edits\n");
    await expect(queue.create({ repo: repo.id, message: "x", extraRepos: ["nope"] })).rejects.toThrow('No repo "nope"');

    const task = await queue.create({ repo: repo.id, message: "TOUCH-OTHERS check both", extraRepos: [other.id, repo.id] });
    expect(task.extraRepos).toEqual([{ repo: other.id, promptIds: ["other-rules"] }]);
    await waitFor(taskWith(queue, task.id, "needs-review"));

    // The CLI runs in the main repo, gets the other one as an extra directory, its prompts, and where it is.
    const [call] = await received();
    expect(call?.cwd).toBe(repo.path);
    expect(call?.args.join(" ")).toContain(`--add-dir ${other.path}`);
    expect(call?.prompt).toBe(
      `GLOBAL RULES\n\nREPO RULES\n\nOTHER RULES: branch off develop yourself\n\nTOUCH-OTHERS check both\n\nOther repositories:\n- other-repo: ${other.path}`,
    );

    // Nothing was created, switched or committed there: what the agent left is just there, uncommitted.
    expect(head(other.path)).toBe("feature/mine");
    expect(sh(other.path, "branch", "--list", "ai/*").trim()).toBe("");
    expect(sh(other.path, "log", "--format=%s").trim()).toBe("init");
    expect(sh(other.path, "status", "--porcelain").trimEnd().split("\n").sort()).toEqual([" M README.md", "?? other-work_1-claude.txt"]);
    // The main repo works as always.
    expect(head(repo.path)).toBe("main");
    const started = (await stores.activity.forTask(task.id)).find((e) => e.event === "started");
    expect(started?.data?.repoPrompts).toEqual([
      { repo: repo.id, id: "repo-rules", name: "Repo rules" },
      { repo: other.id, id: "other-rules", name: "Other rules" },
    ]);

    await queue.markFinished(task.id);
    expect(head(other.path)).toBe("feature/mine");
  });

  it("ticks other repos' prompts per repo, and keeps a repo in one running task at a time", async () => {
    const { dir, queue, repos, repo, received } = await setup();
    const other = await repos.register(await makeRepo(dir, "other-repo"));
    const otherPrompts = await repos.prompts(other.id);
    await otherPrompts.create("Other rules", "OTHER RULES", { default: true });
    await otherPrompts.create("Deploy notes", "DEPLOY NOTES");
    await expect(
      queue.create({ repo: repo.id, message: "x", extraRepos: [other.id], extraRepoPromptIds: { [other.id]: ["nope"] } }),
    ).rejects.toThrow("Unknown repo prompt(s): nope");

    const slow = await queue.create({
      repo: repo.id,
      message: "SLOW look around",
      extraRepos: [other.id],
      extraRepoPromptIds: { [other.id]: ["deploy-notes"] },
    });
    await waitFor(taskWith(queue, slow.id, "running"));
    const [call] = await waitFor(async () => ((await received()).length ? received() : null));
    expect(call?.prompt).toContain("REPO RULES\n\nDEPLOY NOTES\n\nSLOW look around");
    const waiting = await queue.create({ repo: other.id, message: "other only" });
    await waitFor(() => queue.list().then((ts) => ts.find((t) => t.id === waiting.id && t.waitingNote?.includes("other task on this repo"))));
    // A repo in a task's list can't be removed while the task is queued.
    await expect(repos.remove(other.id)).rejects.toThrow("still has 2 task");
    await expect(repos.assertRemovable(other.id)).rejects.toThrow("still has 2 task");
    await queue.discard(slow.id);
    await waitFor(taskWith(queue, waiting.id, "needs-review"));
  });

  it("moves an old worktree task onto its branch in the repo", async () => {
    const { dir, stores, queue, repo } = await setup();
    const wtPath = join(dir, "old-worktree");
    sh(repo.path, "worktree", "add", "-q", "-b", "ai/task_0042_old", wtPath, "main");
    await writeFile(join(wtPath, "unsaved.txt"), "work in the old worktree\n");
    const base = sh(repo.path, "rev-parse", "main").trim();
    await stores.queue.update((q) => {
      q.tasks.push({
        id: "task_0042_old",
        title: "old task",
        repo: repo.id,
        status: "needs-review",
        message: "old",
        attachments: [],
        promptIds: [],
        repoPromptIds: null,
        extraRepos: [],
        checkout: null,
        accountOverride: null,
        model: null,
        effort: null,
        mode: "auto",
        currentAccount: "work_1-claude",
        branch: null,
        worktree: { path: wtPath, branch: "ai/task_0042_old", baseBranch: "main", baseCommit: base },
        session: null,
        replies: [],
        pendingReply: null,
        fallbacks: 0,
        resumeOnStart: false,
        source: null,
        createdAt: "2026-11-18T10:00:00+08:00",
        updatedAt: "2026-11-18T10:00:00+08:00",
      });
    });
    const fresh = new QueueService({ ...(queue as any).deps });
    await fresh.init();

    const task = (await fresh.list()).find((t) => t.id === "task_0042_old");
    expect(task?.branch).toMatchObject({ name: "ai/task_0042_old", base: "main", baseCommit: base });
    expect(task?.worktree).toBeUndefined();
    expect(sh(repo.path, "worktree", "list").trim().split("\n")).toHaveLength(1);
    expect(sh(repo.path, "show", "ai/task_0042_old:unsaved.txt")).toBe("work in the old worktree\n");
    expect((await fresh.diff("task_0042_old")).patch).toContain("unsaved.txt");
  });
});

describe("Hidden repos and subscriptions (Settings → Security)", () => {
  it("a hidden subscription is skipped by the chain, left out of every list, and stays logged in", async () => {
    const { queue, accounts, repos, repo, stores, received } = await setup();
    const before = (await stores.accounts.read()).accounts.find((a) => a.id === "work_1-claude");
    await accounts.setHidden("work_1-claude", true);

    expect((await accounts.list()).map((a) => a.id)).toEqual(["work_2-cursor", "personal-claude"]);
    expect((await repos.listViews())[0]?.accountChain).toEqual(["work_2-cursor"]);

    const created = await queue.create({ repo: repo.id, message: "skip the hidden one" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect((await received()).map((r) => r.label)).toEqual(["work_2-cursor"]);

    // Editing the chain on the page (which never saw the hidden account) keeps it in its place.
    const saved = await repos.update(repo.id, { accountChain: ["personal-claude", "work_2-cursor"] });
    expect(saved.accountChain).toEqual(["personal-claude", "work_2-cursor"]);
    expect((await repos.get(repo.id)).accountChain).toEqual(["work_1-claude", "personal-claude", "work_2-cursor"]);
    await expect(repos.update(repo.id, { accountChain: ["work_1-claude"] })).rejects.toThrow("Unknown accounts");
    await expect(queue.create({ repo: repo.id, message: "x", accountOverride: "work_1-claude" })).rejects.toThrow("No account");

    // Reordering on the Settings page leaves it in its slot too.
    await accounts.reorder(["personal-claude", "work_2-cursor"]);
    expect((await accounts.listRaw()).map((a) => a.id)).toEqual(["work_1-claude", "personal-claude", "work_2-cursor"]);

    // Nothing about its login changed.
    const after = (await stores.accounts.read()).accounts.find((a) => a.id === "work_1-claude");
    expect(after).toMatchObject({ configDir: before?.configDir, status: before?.status, hidden: true });
    expect(existsSync(accounts.configDirOf(after!) as string)).toBe(true);

    await accounts.setHidden("work_1-claude", false);
    expect((await accounts.list()).map((a) => a.id)).toEqual(["work_1-claude", "personal-claude", "work_2-cursor"]);
  });

  it("a hidden repo's tasks, history and usage aren't shown, and its queued tasks wait until it is shown again", async () => {
    const { queue, repos, repo, stores, received } = await setup();
    const done = await queue.create({ repo: repo.id, message: "first" });
    await waitFor(taskWith(queue, done.id, "needs-review"));
    await queue.markFinished(done.id);
    expect((await queue.history()).map((h) => h.taskId)).toEqual([done.id]);

    // Queued before the repo was hidden (a draft never runs; it's made pending once the repo is hidden).
    const waiting = await queue.create({ repo: repo.id, message: "second", draft: true });
    await repos.setHidden(repo.id, true);
    expect(await repos.listViews()).toEqual([]);
    expect(await queue.history()).toEqual([]);
    expect((await queue.historyPage(0, 50)).total).toBe(0);
    // A hidden repo can't be queued on, as the main repo or another one.
    await expect(queue.create({ repo: repo.id, message: "third" })).rejects.toThrow(/No repo/);

    await stores.queue.update((q) => {
      const task = q.tasks.find((t) => t.id === waiting.id);
      if (task) task.status = "pending";
    });
    await queue.tick();
    expect(await queue.list()).toEqual([]);
    const stored = async () => (await stores.queue.read()).tasks.find((t) => t.id === waiting.id);
    expect((await stored())?.status).toBe("pending");
    expect(await received()).toHaveLength(1);

    await repos.setHidden(repo.id, false);
    await queue.tick();
    await waitFor(taskWith(queue, waiting.id, "needs-review"));
    expect(await received()).toHaveLength(2);
    expect((await queue.history()).map((h) => h.taskId)).toEqual([done.id]);
  });
});

describe("statusBeforeEnd", () => {
  const entry = (event: string, account: string | null = null, detail = "", data?: Record<string, unknown>) =>
    ({ id: "x", at: "2026-01-01T00:00:00", taskId: "t", repo: "r", account, event, detail, data }) as ActivityEntry;
  it("reads the status the task had before it ended", () => {
    expect(statusBeforeEnd([entry("queued"), entry("discarded")])).toBe("pending");
    expect(statusBeforeEnd([entry("queued"), entry("cancelled")])).toBe("pending");
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("discarded")])).toBe("interrupted");
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("finished", "a"), entry("marked-finished", "a")])).toBe("needs-review");
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("cancelled", "a"), entry("discarded")])).toBe("interrupted");
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("finished", "a"), entry("reply"), entry("discarded")])).toBe("needs-review");
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("failed", "a")])).toBe("interrupted");
    // A run that never started: it was still waiting (a reply's task was waiting for review).
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("warning", "a", "Not started: x", { reply: false }), entry("discarded")])).toBe("pending");
    expect(statusBeforeEnd([entry("queued"), entry("started", "a"), entry("warning", "a", "Not started: x", { reply: true }), entry("discarded")])).toBe("needs-review");
    expect(statusBeforeEnd([entry("queued"), entry("cancelled"), entry("restored", null, "", { status: "pending" }), entry("discarded")])).toBe("pending");
  });
});

describe("QueueService: a CLI that can't start", () => {
  it("keeps every queued task (and its files) in the queue and says why they wait", async () => {
    const { queue, stores, repo, attachments } = await setup(["work_1-claude"]);
    await stores.settings.update((s) => {
      s.providers["claude-code"].binary = join(repo.path, "nonexistent", "claude");
    });
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const file = await attachments.save(png, "screen.png", "image/png");
    const ids: string[] = [];
    for (let i = 1; i <= 5; i++) {
      ids.push((await queue.create({ repo: repo.id, message: `overnight task ${i}`, attachmentIds: i === 1 ? [file.id] : [] })).id);
    }
    const tasks = await waitFor(async () => {
      const list = await queue.list();
      return list.length === 5 && list.every((t) => t.status === "pending" && t.waitingNote) && list;
    });
    expect(tasks.map((t) => t.id).sort()).toEqual([...ids].sort());
    expect(tasks[0]?.waitingNote).toMatch(/Can't start work_1-claude's CLI: Command not found: .*Trying again at/);
    await queue.settleAttachments();
    expect(await attachments.find(file.id)).not.toBeNull();
    const ended = (await stores.activity.taskSummaries()).filter((s) => s.terminal);
    expect(ended).toEqual([]);
  });

  it("names a missing repo folder as the folder, and waits like an unreachable repo", async () => {
    const { dir, queue, repo } = await setup(["work_1-claude"]);
    await rename(repo.path, join(dir, "moved-away"));
    const created = await queue.create({ repo: repo.id, message: "fix it" });
    const waiting = await waitFor(async () => (await queue.list()).find((t) => t.id === created.id && t.status === "pending" && t.waitingNote));
    expect(waiting.waitingNote).toMatch(/Unable to load .*Folder not found/);
    expect(waiting.waitingNote).not.toMatch(/Command not found/);
  });
});

describe("QueueService: a Claude login stuck behind a lock folder (issue #99)", () => {
  it("clears an old token-refresh lock before a run, and leaves a fresh one alone", async () => {
    const { queue, accounts, repo } = await setup(["work_1-claude"]);
    const account = (await accounts.listRaw()).find((a) => a.id === "work_1-claude");
    const configDir = account ? accounts.configDirOf(account) : null;
    if (!configDir) throw new Error("no config dir");
    const lock = join(configDir, ".oauth_refresh.lock");
    await mkdir(lock, { recursive: true });
    const hourAgo = new Date(Date.now() - 3600_000);
    await utimes(lock, hourAgo, hourAgo);
    const besideLock = `${configDir}.lock`;
    await mkdir(besideLock); // fresh: someone holds it right now
    const created = await queue.create({ repo: repo.id, message: "AUTH401 please" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect(existsSync(lock)).toBe(false);
    expect(existsSync(besideLock)).toBe(true);
    expect(existsSync(join(configDir, "..", ".stale-locks"))).toBe(false);
  });

  it("a 401 run clears the stuck lock and retries once on the same account", async () => {
    const { queue, stores, accounts, repo, received } = await setup(["work_1-claude"]);
    const created = await queue.create({ repo: repo.id, message: "AUTH401-STUCK please" });
    await waitFor(taskWith(queue, created.id, "needs-review"));
    expect((await received()).map((r) => r.label)).toEqual(["work_1-claude", "work_1-claude"]);
    expect((await accounts.list()).find((a) => a.id === "work_1-claude")?.status).toBe("available");
    const warning = (await stores.activity.forTask(created.id)).find((e) => e.event === "warning" && e.detail.includes("Trying once more"));
    expect(warning?.detail).toContain(".oauth_refresh.lock");
  });

  it("when runs keep getting 401 though auth status says logged in, says logging in again may not help", async () => {
    const { queue, stores, accounts, repo, received } = await setup(["work_1-claude"]);
    const created = await queue.create({ repo: repo.id, message: "AUTH401-ALWAYS" });
    await waitFor(async () => (await accounts.list()).find((a) => a.id === "work_1-claude" && a.status === "logged-out"));
    expect((await received()).length).toBe(2);
    const history = await stores.activity.forTask(created.id);
    expect(history.some((e) => e.event === "warning" && e.detail.includes("Trying once more"))).toBe(true);
    expect(history.some((e) => e.event === "warning" && e.detail.includes("logging in again may not help"))).toBe(true);
  });
});

describe("QueueService: run bookkeeping survives an I/O error", () => {
  it("a throw right after the spawn neither orphans the CLI nor frees its repo", async () => {
    const dir = await tempDir();
    const hold = join(dir, "release");
    process.env.FAKE_HOLD_FILE = hold;
    const throwing: Broadcaster = {
      ...nullBroadcaster,
      taskStatus: (id, status, detail) => {
        if (status === "running") throw new Error("EPERM: operation not permitted, open 'queue.json'");
        nullBroadcaster.taskStatus(id, status, detail);
      },
    };
    const { queue, repo, received } = await setup(["work_1-claude"], throwing);
    const first = await queue.create({ repo: repo.id, message: "HOLD first" });
    await waitFor(async () => (await received()).length === 1);
    const second = await queue.create({ repo: repo.id, message: "second" });
    await new Promise((r) => setTimeout(r, 400));
    // Still tracked as running, and its repo still held: the second task waits.
    const list = await queue.list();
    expect(list.find((t) => t.id === first.id)?.status).toBe("running");
    expect(list.find((t) => t.id === second.id)?.status).toBe("pending");
    expect(await received()).toHaveLength(1);
    await writeFile(hold, "");
    await waitFor(taskWith(queue, first.id, "needs-review"));
    await waitFor(taskWith(queue, second.id, "needs-review"));
    expect(await received()).toHaveLength(2);
  });

  it("a failed queue write when a run ends leaves the task interrupted, not running", async () => {
    const dir = await tempDir();
    const hold = join(dir, "release");
    process.env.FAKE_HOLD_FILE = hold;
    const { queue, stores, repo, received } = await setup(["work_1-claude"]);
    const task = await queue.create({ repo: repo.id, message: "HOLD job" });
    await waitFor(async () => (await received()).length === 1);
    await waitFor(taskWith(queue, task.id, "running"));

    const update = stores.queue.update.bind(stores.queue);
    let failures = 1;
    stores.queue.update = ((change) => {
      if (failures-- > 0) {
        return Promise.reject(Object.assign(new Error("EPERM: operation not permitted, rename 'queue.json.tmp' -> 'queue.json'"), { code: "EPERM" }));
      }
      return update(change);
    }) as typeof stores.queue.update;

    await writeFile(hold, "");
    const ended = await waitFor(taskWith(queue, task.id, "interrupted"));
    expect(ended.currentAccount).toBeNull();
    const log = await stores.activity.forTask(task.id);
    expect(log.at(-1)?.event).toBe("interrupted");
    expect(log.at(-1)?.detail).toMatch(/couldn't be recorded \(EPERM/);
    // Nothing is attached and nothing is running: it can be retried.
    await queue.retry(task.id);
    await waitFor(taskWith(queue, task.id, "needs-review"));
  });
});

describe("QueueService: pausing the whole queue", () => {
  it("pausing stops the running task and keeps it pending with its output; resuming runs it again", async () => {
    const { dir, queue, repo, received } = await setup();
    const hold = join(dir, "hold-pause");
    process.env.FAKE_HOLD_FILE = hold;
    const first = await queue.create({ repo: repo.id, message: "HOLD first job" });
    const second = await queue.create({ repo: repo.id, message: "second job" });
    await waitFor(async () => queue.replay(first.id).events.some((e) => e.kind === "init"));

    await queue.setPaused(true);
    expect(await queue.isPaused()).toBe(true);
    const paused = await waitFor(taskWith(queue, first.id, "pending"));
    expect(paused.session).toBeNull();
    await waitFor(async () => (await queue.list()).every((t) => t.waitingNote === PAUSED_NOTE));
    // The output so far stays on screen.
    expect(queue.replay(first.id).events.some((e) => e.kind === "user")).toBe(true);

    // Queued while paused: it waits too, and nothing starts.
    const third = await queue.create({ repo: repo.id, message: "third job" });
    await waitFor(async () => (await queue.list()).find((t) => t.id === third.id)?.waitingNote === PAUSED_NOTE);
    await new Promise((r) => setTimeout(r, 300));
    expect((await received()).length).toBe(1);
    expect((await queue.list()).map((t) => t.status)).toEqual(["pending", "pending", "pending"]);

    await writeFile(hold, "");
    await queue.setPaused(false);
    expect(await queue.isPaused()).toBe(false);
    for (const t of [first, second, third]) await waitFor(taskWith(queue, t.id, "needs-review"));
    // The paused task ran again first (starting over), then the others in queue order.
    expect((await received()).map((c) => c.prompt)).toEqual([
      FULL("HOLD first job"),
      FULL("HOLD first job"),
      FULL("second job"),
      FULL("third job"),
    ]);
    // Its output kept what the paused run showed, then the new run's.
    expect(queue.replay(first.id).events.filter((e) => e.kind === "user")).toHaveLength(2);
  });

  it("a reply stopped by the pause resumes its session with the same reply", async () => {
    const { dir, queue, repo, received } = await setup();
    const hold = join(dir, "hold-reply");
    process.env.FAKE_HOLD_FILE = hold;
    await writeFile(hold, "");
    const task = await queue.create({ repo: repo.id, message: "first" });
    const reviewed = await waitFor(taskWith(queue, task.id, "needs-review"));
    await rm(hold);

    await queue.reply(task.id, "HOLD keep going");
    await waitFor(async () => queue.replay(task.id).events.filter((e) => e.kind === "init").length === 2);
    await queue.setPaused(true);
    const paused = await waitFor(taskWith(queue, task.id, "pending"));
    expect(paused.pendingReply).not.toBeNull();
    expect(paused.session?.sessionId).toBe(reviewed.session?.sessionId);

    await writeFile(hold, "");
    await queue.setPaused(false);
    const done = await waitFor(async () => {
      const t = (await queue.list()).find((x) => x.id === task.id);
      return t?.status === "needs-review" && t.pendingReply === null ? t : null;
    });
    expect(done.session?.sessionId).toBe(reviewed.session?.sessionId);
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("first"), "HOLD keep going", "HOLD keep going"]);
    expect((await received()).at(-1)?.args).toContain("--resume");
  });

  it("the pause holds after a restart", async () => {
    const { queue, repo, received } = await setup();
    await queue.setPaused(true);
    await queue.shutdown();
    const fresh = new QueueService({ ...(queue as any).deps });
    await fresh.init();
    expect(await fresh.isPaused()).toBe(true);
    const task = await fresh.create({ repo: repo.id, message: "waits" });
    await waitFor(async () => (await fresh.list()).find((t) => t.id === task.id)?.waitingNote === PAUSED_NOTE);
    expect(await received()).toEqual([]);
    await fresh.setPaused(false);
    await waitFor(taskWith(fresh, task.id, "needs-review"));
    await fresh.shutdown();
  });
});

describe("QueueService: notification when a run ends", () => {
  it.each([
    ["finishes", "one job", "Task ready for review", "needs-review"],
    ["fails", "FAIL one job", "Task failed", undefined],
  ])("goes out after the queue update that shows it, when a task %s", async (_how, message, title, status) => {
    // What a page knows when the notification arrives (it plays a sound if nothing is left to do).
    let shown: TaskView[] = [];
    const seen: { title: string; status: string | undefined }[] = [];
    const { queue, repo } = await setup(undefined, {
      ...nullBroadcaster,
      queueUpdated: (tasks) => {
        shown = structuredClone(tasks);
      },
      notify: (taskId, t) => seen.push({ title: t, status: shown.find((x) => x.id === taskId)?.status }),
    });
    await queue.create({ repo: repo.id, message });
    await waitFor(async () => seen.length > 0);
    expect(seen).toEqual([{ title, status }]);
  });
});

describe("QueueService: long-run check and pausing one task", () => {
  const notifications = () => {
    const sent: { taskId: string; title: string }[] = [];
    const broadcaster: Broadcaster = { ...nullBroadcaster, notify: (taskId, title) => sent.push({ taskId, title }) };
    return { sent, broadcaster };
  };

  it("asks after the long-run time, and asks again after keep running", async () => {
    const { sent, broadcaster } = notifications();
    const { dir, queue, repo } = await setup(undefined, broadcaster, undefined, 300);
    const hold = join(dir, "hold-long");
    process.env.FAKE_HOLD_FILE = hold;
    const task = await queue.create({ repo: repo.id, message: "HOLD long job" });
    await waitFor(async () => (await queue.list()).find((t) => t.id === task.id && t.askContinue));
    // The notification goes out just after the flag is saved: wait for it, not only the flag.
    await waitFor(async () => sent.some((n) => n.taskId === task.id && n.title === "Task still running"));

    await queue.keepRunning(task.id);
    expect((await queue.list()).find((t) => t.id === task.id)?.askContinue).toBeUndefined();
    await waitFor(async () => (await queue.list()).find((t) => t.id === task.id && t.askContinue));
    await waitFor(async () => sent.filter((n) => n.title === "Task still running").length === 2);
    expect(sent.filter((n) => n.title === "Task still running")).toHaveLength(2);

    // The run ends: the question goes with it.
    await writeFile(hold, "");
    const done = await waitFor(taskWith(queue, task.id, "needs-review"));
    expect(done.askContinue).toBeUndefined();
  });

  it("pausing a running task puts it back to pending, lets the next task start, and resuming runs it again", async () => {
    const { dir, queue, repo, received, stores } = await setup(undefined, nullBroadcaster, undefined, 200);
    const hold = join(dir, "hold-one");
    process.env.FAKE_HOLD_FILE = hold;
    const first = await queue.create({ repo: repo.id, message: "HOLD first job" });
    const second = await queue.create({ repo: repo.id, message: "second job" });
    await waitFor(async () => (await queue.list()).find((t) => t.id === first.id && t.askContinue));

    await queue.setTaskPaused(first.id, true);
    const paused = await waitFor(taskWith(queue, first.id, "pending"));
    expect(paused.paused).toBe(true);
    expect(paused.askContinue).toBeUndefined();
    await waitFor(taskWith(queue, second.id, "needs-review"));
    await new Promise((r) => setTimeout(r, 300));
    expect((await queue.list()).find((t) => t.id === first.id)).toMatchObject({ status: "pending", waitingNote: TASK_PAUSED_NOTE });
    expect((await stores.activity.forTask(first.id)).some((e) => e.detail === "Paused by you: it runs again when you resume it.")).toBe(true);
    // The output so far stays on screen.
    expect(queue.replay(first.id).events.some((e) => e.kind === "user")).toBe(true);

    await writeFile(hold, "");
    await queue.setTaskPaused(first.id, false);
    const done = await waitFor(taskWith(queue, first.id, "needs-review"));
    expect(done.paused).toBeUndefined();
    expect((await received()).map((c) => c.prompt)).toEqual([FULL("HOLD first job"), FULL("second job"), FULL("HOLD first job")]);
    expect(queue.replay(first.id).events.filter((e) => e.kind === "user")).toHaveLength(2);
  });

  it("only a running or pending task can be paused", async () => {
    const { queue, repo } = await setup();
    const task = await queue.create({ repo: repo.id, message: "quick" });
    await waitFor(taskWith(queue, task.id, "needs-review"));
    await expect(queue.setTaskPaused(task.id, true)).rejects.toThrow(/Only a running or pending task/);
  });
});
