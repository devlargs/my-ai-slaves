/**
 * Hidden repos and subscriptions (Settings → Security) through the real routes: every route that takes
 * a repo or task id answers 404 for a hidden repo, and no response names a hidden subscription.
 */
import { execFileSync } from "node:child_process";
import { chmod, mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type ActivityEntry, platformKey, type TaskView } from "@my-ai-slaves/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { EventEmitter } from "node:events";
import type { ServerMessage } from "@my-ai-slaves/shared";
import type { WebSocket } from "ws";
import { afterEach, describe, expect, it } from "vitest";
import { registerRoutes } from "../src/http/routes";
import { LoginService } from "../src/login/login-service";
import { createAdapters } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import { CloudSync } from "../src/services/cloud/cloud-sync";
import { GithubIssueWatcher } from "../src/services/github-issues";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { QueueService } from "../src/services/queue-service";
import { RepoActions } from "../src/services/repo-actions";
import { RepoGit } from "../src/services/repo-git";
import { RepoService } from "../src/services/repo-service";
import { ScriptService } from "../src/services/script-service";
import { TerminalService } from "../src/services/terminal-service";
import { hiddenHere } from "../src/services/visibility";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { WsHub } from "../src/ws/hub";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

async function makeGitRepo(parent: string, name: string): Promise<string> {
  const repo = join(parent, name);
  await mkdir(repo, { recursive: true });
  sh(repo, "init", "-q", "-b", "main");
  sh(repo, "config", "user.email", "t@example.com");
  sh(repo, "config", "user.name", "T");
  await writeFile(join(repo, "README.md"), "hi\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "init");
  return realpath(repo);
}

async function waitFor(fn: () => Promise<boolean>, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (!(await fn())) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}

const apps: FastifyInstance[] = [];
const queues: QueueService[] = [];
const loginServices: LoginService[] = [];

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

afterEach(async () => {
  // A login left waiting for its code keeps a CLI running in the test's temp folder: Windows won't
  // delete that folder until it has exited, so stop it and wait before helpers' cleanup removes it.
  for (const logins of loginServices.splice(0)) {
    const pids = [...(logins as unknown as { sessions: Map<string, { pty: { pid: number } }> }).sessions.values()].map((s) => s.pty.pid);
    logins.closeAll();
    const start = Date.now();
    while (pids.some(isRunning) && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 50));
  }
  for (const q of queues.splice(0)) await q.shutdown();
  for (const a of apps.splice(0)) await a.close();
});

async function app() {
  const claude = fakeCli("fake-claude");
  if (process.platform !== "win32") await chmod(claude, 0o755);
  const dir = await tempDir();
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger() });
  await stores.settings.update((st) => {
    st.providers["claude-code"].binary = claude;
  });
  const adapters = createAdapters();
  const hub = new WsHub();
  const accounts = new AccountService(stores, adapters, hub);
  const repos = new RepoService(stores);
  const git = new RepoGit();
  const attachments = new AttachmentStore(stores.paths.attachmentsDir);
  const prompts = new PromptLibrary(stores);
  const scripts = new ScriptService(hub);
  const terminals = new TerminalService(hub);
  const assembler = new PromptAssembler({ globalBasePrompt: async () => (await stores.settings.read()).basePrompt });
  const queue = new QueueService({ stores, accounts, repos, git, assembler, adapters, broadcaster: hub, attachments, prompts });
  const issues = new GithubIssueWatcher({ stores, repos, queue });
  const actions = new RepoActions((repoId) => queue.busyRepoIds().has(repoId));
  const logins = new LoginService(stores, accounts, adapters, { loginUpdated: () => {}, onLoggedIn: () => {} });
  const cloud = new CloudSync({
    stores,
    accounts,
    repos,
    prompts,
    storeFactory: () => {
      throw new Error("no cloud in this test");
    },
    busyRepoIds: () => queue.busyRepoIds(),
    runningTasks: () => queue.runningTasks(),
    onStatus: () => {},
    env: {},
  });
  const server = Fastify({ logger: false });
  hub.setSources({
    listQueue: () => queue.list(),
    listAccounts: () => accounts.list(),
    replay: (taskId) => queue.replayForView(taskId),
    scriptRuns: (repoId) => scripts.replay(repoId),
    terminals,
    taskShown: (taskId) => queue.isShown(taskId),
    repoShown: async (repoId) => {
      const repo = (await repos.list()).find((r) => r.id === repoId);
      return !repo || !hiddenHere(repo);
    },
  });
  registerRoutes(server, {
    stores,
    accounts,
    repos,
    queue,
    assembler,
    adapters,
    logins,
    attachments,
    prompts,
    git,
    actions,
    scripts,
    terminals,
    issues,
    cloud,
    visibilityChanged: () => hub.recheckVisibility(),
  });
  await server.ready();
  apps.push(server);
  queues.push(queue);
  loginServices.push(logins);
  await cloud.prepare();
  await queue.init();
  const api = async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: unknown) => {
    const res = await server.inject({ method, url, payload: payload as object | undefined });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
  };
  return { dir, stores, accounts, repos, queue, hub, api };
}

/** A WebSocket as the hub uses it: messages in through `emit("message")`, everything sent kept. */
function fakeSocket() {
  const socket = Object.assign(new EventEmitter(), { OPEN: 1, readyState: 1, sent: [] as ServerMessage[] }) as EventEmitter & {
    OPEN: number;
    readyState: number;
    sent: ServerMessage[];
    send(data: string): void;
  };
  socket.send = (data: string) => socket.sent.push(JSON.parse(data) as ServerMessage);
  return socket;
}

describe("hidden repos and subscriptions through the routes", () => {
  it("404 for every per-repo and per-task route of a hidden repo; a hidden subscription is never named", async () => {
    const t = await app();
    await t.accounts.create("work", "claude-code");
    await t.accounts.create("spare", "claude-code");
    const shown = await t.repos.register(await makeGitRepo(t.dir, "shown-repo"));
    const secret = await t.repos.register(await makeGitRepo(t.dir, "secret-repo"));
    for (const r of [shown, secret]) await t.repos.update(r.id, { accountChain: ["work", "spare"] });
    const visible = await t.queue.create({ repo: shown.id, message: "visible task" });
    const hiddenTask = await t.queue.create({ repo: secret.id, message: "SECRET task" });
    const status = async (id: string) => (await t.stores.queue.read()).tasks.find((x) => x.id === id)?.status;
    await waitFor(async () => (await status(visible.id)) === "needs-review" && (await status(hiddenTask.id)) === "needs-review");
    const prompt = await t.api("POST", `/api/repos/${secret.id}/prompts`, { name: "p", body: "b" });
    expect(prompt.status).toBe(201);

    expect((await t.api("PUT", "/api/visibility", { kind: "repo", id: secret.id, hidden: true })).status).toBe(200);
    expect((await t.api("PUT", "/api/visibility", { kind: "account", id: "work", hidden: true })).status).toBe(200);

    const repoRoutes: [method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown][] = [
      ["PATCH", "", { name: "renamed" }],
      ["DELETE", ""],
      ["POST", "/path", { path: t.dir }],
      ["POST", "/check"],
      ["GET", "/graph"],
      ["GET", "/pulls"],
      ["POST", "/git/undo"],
      ["POST", "/git/redo"],
      ["POST", "/git/pull", { mode: "merge" }],
      ["POST", "/git/branch", { name: "x" }],
      ["POST", "/git/stage", { paths: ["README.md"] }],
      ["POST", "/git/unstage", { paths: ["README.md"] }],
      ["POST", "/git/commit", { summary: "x" }],
      ["POST", "/git/ref", { action: "checkout", ref: "main" }],
      ["GET", "/rebase-plan?onto=main"],
      ["GET", "/compare/abcdef1"],
      ["GET", "/wip"],
      ["GET", "/commits/abcdef1"],
      ["GET", "/skills"],
      ["GET", "/scripts"],
      ["POST", "/scripts/run", { script: "build" }],
      ["POST", "/scripts/stop", { script: "build" }],
      ["POST", "/terminal/start", { cols: 80, rows: 24 }],
      ["POST", "/terminal/stop"],
      ["GET", "/github-issues"],
      ["GET", "/prompts"],
      ["POST", "/prompts", { name: "p", body: "b" }],
      ["PUT", "/prompts/order", { ids: [] }],
      ["PATCH", `/prompts/${prompt.body.id}`, { name: "q" }],
      ["DELETE", `/prompts/${prompt.body.id}`],
    ];
    for (const [method, path, body] of repoRoutes) {
      const res = await t.api(method, `/api/repos/${secret.id}${path}`, body);
      expect({ route: `${method} ${path}`, status: res.status }).toEqual({ route: `${method} ${path}`, status: 404 });
    }
    // The shown repo still answers.
    expect((await t.api("GET", `/api/repos/${shown.id}/graph`)).status).toBe(200);
    expect((await t.api("GET", `/api/repos/${shown.id}/prompts`)).status).toBe(200);
    expect((await t.api("POST", "/api/prompt/preview", { repo: secret.id, message: "hi" })).status).toBe(404);
    expect((await t.api("POST", "/api/prompt/preview", { repo: shown.id, extraRepos: [secret.id], message: "hi" })).status).toBe(404);

    // Neither as the main repo nor as another repo can a hidden one be queued.
    const queuedBefore = (await t.stores.queue.read()).tasks.length;
    for (const body of [
      { repo: secret.id, message: "sneak in" },
      { repo: shown.id, extraRepos: [secret.id], message: "sneak in" },
      { repo: shown.id, extraRepos: [secret.id], message: "sneak in", draft: true },
    ]) {
      const res = await t.api("POST", "/api/tasks", body);
      expect(res.status).toBe(404);
    }
    expect((await t.stores.queue.read()).tasks.length).toBe(queuedBefore);

    // Registering its folder again is refused without naming it.
    const again = await t.api("POST", "/api/repos", { path: secret.path });
    expect(again.status).toBe(409);
    expect(JSON.stringify(again.body)).not.toContain(secret.id);
    expect(JSON.stringify(again.body)).not.toContain("secret");
    // A shown repo's conflict still says which one it is.
    expect(JSON.stringify((await t.api("POST", "/api/repos", { path: shown.path })).body)).toContain(shown.id);

    const taskRoutes: [method: "GET" | "POST", path: string, body?: unknown][] = [
      ["GET", "/history"],
      ["GET", "/diff"],
      ["POST", "/cancel"],
      ["POST", "/retry"],
      ["POST", "/restore"],
      ["POST", "/reply", { message: "more" }],
      ["POST", "/finish"],
      ["POST", "/discard", {}],
    ];
    for (const [method, path, body] of taskRoutes) {
      const res = await t.api(method, `/api/tasks/${hiddenTask.id}${path}`, body);
      expect({ route: `${method} ${path}`, status: res.status }).toEqual({ route: `${method} ${path}`, status: 404 });
    }
    expect(await t.queue.replayForView(hiddenTask.id)).toEqual({ events: [], raw: [], rawChars: 0 });
    expect(await t.queue.isShown(hiddenTask.id)).toBe(false);
    // Still on disk, untouched.
    expect(await status(hiddenTask.id)).toBe("needs-review");

    // The visible task ran on the hidden "work": its history never names it.
    expect((await t.api("GET", `/api/tasks/${visible.id}/diff`)).status).toBe(200);
    const history = await t.api("GET", `/api/tasks/${visible.id}/history`);
    expect(history.status).toBe(200);
    const entries = history.body as ActivityEntry[];
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.some((e) => e.event === "started" && e.account === null)).toBe(true);
    expect(JSON.stringify(entries)).not.toMatch(/(?<![\w-])work(?![\w-])/);
    expect(entries.find((e) => e.event === "started")?.detail).toContain("a hidden subscription");
    const tasks = (await t.api("GET", "/api/tasks")).body as TaskView[];
    expect(tasks.map((x) => x.id)).toEqual([visible.id]);
    expect(JSON.stringify(tasks)).not.toMatch(/(?<![\w-])work(?![\w-])/);

    // Shown again: everything answers as before.
    await t.api("PUT", "/api/visibility", { kind: "repo", id: secret.id, hidden: false });
    expect((await t.api("GET", `/api/repos/${secret.id}/prompts`)).status).toBe(200);
    expect((await t.api("GET", `/api/tasks/${hiddenTask.id}/history`)).status).toBe(200);
  });

  it("404 for every per-account and per-login route of a hidden subscription", async () => {
    const t = await app();
    await t.accounts.create("secretacct", "claude-code");
    await t.accounts.create("shownacct", "claude-code");
    const login = await t.api("POST", "/api/accounts/secretacct/login");
    expect(login.status).toBe(200);
    const loginId = login.body.loginId as string;
    expect((await t.api("GET", `/api/logins/${loginId}`)).status).toBe(200);

    expect((await t.api("PUT", "/api/visibility", { kind: "account", id: "secretacct", hidden: true })).status).toBe(200);
    expect((await t.api("GET", "/api/accounts")).body.map((a: { id: string }) => a.id)).toEqual(["shownacct"]);
    const calls: Array<["GET" | "POST" | "DELETE", string, unknown?]> = [
      ["POST", "/api/accounts/secretacct/check"],
      ["POST", "/api/accounts/secretacct/clear-limit"],
      ["POST", "/api/accounts/secretacct/login"],
      ["DELETE", "/api/accounts/secretacct"],
      ["GET", `/api/logins/${loginId}`],
      ["POST", `/api/logins/${loginId}/code`, { code: "abc" }],
      ["POST", `/api/logins/${loginId}/cancel`],
    ];
    for (const [method, url, body] of calls) {
      const res = await t.api(method, url, body);
      expect([url, res.status]).toEqual([url, 404]);
      expect(JSON.stringify(res.body)).not.toContain("hidden");
    }
    // Still there, untouched.
    expect((await t.accounts.get("secretacct")).hidden).toBe(true);

    // Taking a hidden one's name answers exactly as taking a shown one's.
    const takenHidden = await t.api("POST", "/api/accounts", { label: "secretacct", provider: "claude-code" });
    const takenShown = await t.api("POST", "/api/accounts", { label: "shownacct", provider: "claude-code" });
    expect(takenHidden.status).toBe(409);
    expect(takenShown.status).toBe(409);
    expect(takenHidden.body.error.replace("secretacct", "X")).toBe(takenShown.body.error.replace("shownacct", "X"));
    expect(takenHidden.body.error).not.toContain("exists");

    // Shown again: everything answers as before.
    await t.api("PUT", "/api/visibility", { kind: "account", id: "secretacct", hidden: false });
    expect((await t.api("GET", `/api/logins/${loginId}`)).status).toBe(200);
    expect((await t.api("POST", "/api/accounts/secretacct/clear-limit")).status).toBe(200);
  });

  it("hiding a repo closes its task and script views already open, and nothing more of theirs is sent", async () => {
    const t = await app();
    await t.accounts.create("work", "claude-code");
    const secret = await t.repos.register(await makeGitRepo(t.dir, "secret-repo"));
    const other = await t.repos.register(await makeGitRepo(t.dir, "other-repo"));
    for (const r of [secret, other]) await t.repos.update(r.id, { accountChain: ["work"] });
    const task = await t.queue.create({ repo: secret.id, message: "secret task" });
    const kept = await t.queue.create({ repo: other.id, message: "other task" });
    const status = async (id: string) => (await t.stores.queue.read()).tasks.find((x) => x.id === id)?.status;
    await waitFor(async () => (await status(task.id)) === "needs-review" && (await status(kept.id)) === "needs-review");

    const socket = fakeSocket();
    t.hub.handle(socket as unknown as WebSocket);
    const send = (msg: object) => socket.emit("message", Buffer.from(JSON.stringify(msg)));
    send({ type: "subscribe", topic: "task", taskId: task.id });
    send({ type: "subscribe", topic: "task-raw", taskId: task.id });
    send({ type: "subscribe", topic: "task", taskId: kept.id });
    send({ type: "subscribe", topic: "repo-scripts", repoId: secret.id });
    send({ type: "subscribe", topic: "repo-terminal", repoId: secret.id });
    send({ type: "subscribe", topic: "scripts" });
    await waitFor(async () => socket.sent.filter((m) => m.type === "task.replay").length === 2 && socket.sent.some((m) => m.type === "scripts.replay") && socket.sent.some((m) => m.type === "terminal.replay"));

    expect((await t.api("PUT", "/api/visibility", { kind: "repo", id: secret.id, hidden: true })).status).toBe(200);
    // The page is told, so it can say the view is gone instead of freezing.
    expect(socket.sent).toContainEqual({ type: "task.closed", taskId: task.id });
    expect(socket.sent).toContainEqual({ type: "scripts.closed", repoId: secret.id });
    expect(socket.sent).toContainEqual({ type: "terminal.closed", repoId: secret.id });
    expect(socket.sent.filter((m) => m.type === "task.closed")).toHaveLength(1);
    expect(socket.sent.at(-1)).toEqual({ type: "scripts.changed" });

    socket.sent.length = 0;
    const event = { kind: "message" as const, text: "late output" };
    t.hub.taskEvent(task.id, event);
    t.hub.taskRaw(task.id, { src: "stdout", line: "late raw" });
    t.hub.taskStatus(task.id, "pending", null);
    t.hub.scriptOutput(secret.id, "run-1", "late script output");
    t.hub.terminalOutput(secret.id, "late terminal output");
    t.hub.taskEvent(kept.id, event);
    // Only the other repo's task still streams (and the queue-wide status, which this socket didn't ask for).
    expect(socket.sent).toEqual([{ type: "task.event", taskId: kept.id, event }]);

    // Asking again is refused while it's hidden.
    send({ type: "subscribe", topic: "task", taskId: task.id });
    send({ type: "subscribe", topic: "repo-scripts", repoId: secret.id });
    await new Promise((r) => setTimeout(r, 100));
    expect(socket.sent.filter((m) => m.type === "task.replay" || m.type === "scripts.replay")).toEqual([]);
  });
  it("a repo hidden on this kind of computer only is hidden here; hidden on the other kind, it is shown", async () => {
    const t = await app();
    const here = platformKey(process.platform);
    const other = here === "mac" ? "windows" : "mac";
    const local = await t.repos.register(await makeGitRepo(t.dir, "here-hidden"));
    const elsewhere = await t.repos.register(await makeGitRepo(t.dir, "other-hidden"));

    // Hidden on the other kind of computer: still shown on this one.
    const set = await t.api("PUT", "/api/visibility", { kind: "repo", id: elsewhere.id, hidden: true, platform: other });
    expect(set.status).toBe(200);
    expect(set.body.repos.find((r: { id: string }) => r.id === elsewhere.id)).toMatchObject({ hidden: false, hiddenOn: [other], hiddenHere: false });
    // Hidden on this one (written as another computer's "Hide on …" would leave it; CI runs on Linux too).
    await t.stores.repos.update((f) => {
      const r = f.repos.find((x) => x.id === local.id);
      if (r) r.hiddenOn = [here];
    });

    const listed = (await t.api("GET", "/api/repos")).body.map((r: { id: string }) => r.id);
    expect(listed).toEqual([elsewhere.id]);
    expect((await t.api("GET", `/api/repos/${local.id}/graph`)).status).toBe(404);
    expect((await t.api("POST", "/api/tasks", { repo: local.id, message: "x" })).status).toBe(404);
    expect((await t.api("GET", "/api/visibility")).body.repos.find((r: { id: string }) => r.id === local.id)).toMatchObject({
      hidden: false,
      hiddenOn: [here],
      hiddenHere: true,
    });

    // Shown on the other kind again: the list leaves `hiddenOn` out of the file once it's empty.
    expect((await t.api("PUT", "/api/visibility", { kind: "repo", id: elsewhere.id, hidden: false, platform: other })).status).toBe(200);
    expect((await t.stores.repos.read()).repos.find((r) => r.id === elsewhere.id)?.hiddenOn).toBeUndefined();

    // Only repos can be hidden per platform.
    await t.accounts.create("work", "claude-code");
    expect((await t.api("PUT", "/api/visibility", { kind: "account", id: "work", hidden: true, platform: "mac" })).status).toBe(400);
    expect((await t.accounts.get("work")).hidden).toBe(false);
  });

  it("setting a repo's path to a hidden repo's folder is refused without naming it", async () => {
    const t = await app();
    const secret = await t.repos.register(await makeGitRepo(t.dir, "secret-repo"));
    const other = await t.repos.register(await makeGitRepo(t.dir, "other-repo"));
    expect((await t.api("PUT", "/api/visibility", { kind: "repo", id: secret.id, hidden: true })).status).toBe(200);

    const res = await t.api("POST", `/api/repos/${other.id}/path`, { path: secret.path });
    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).not.toContain(secret.id);
    expect(JSON.stringify(res.body)).not.toContain(secret.name);
    expect(JSON.stringify(res.body)).not.toContain("secret");
    expect((await t.repos.list()).find((r) => r.id === other.id)?.path).toBe(other.path);
  });

  it("a cross-repo task whose other repo is hidden is left out of History and usage", async () => {
    const t = await app();
    await t.accounts.create("work", "claude-code");
    const shown = await t.repos.register(await makeGitRepo(t.dir, "shown-repo"));
    const secret = await t.repos.register(await makeGitRepo(t.dir, "secret-repo"));
    for (const r of [shown, secret]) await t.repos.update(r.id, { accountChain: ["work"] });
    const solo = await t.queue.create({ repo: shown.id, message: "solo task" });
    const cross = await t.queue.create({ repo: shown.id, extraRepos: [secret.id], message: "cross task" });
    const status = async (id: string) => (await t.stores.queue.read()).tasks.find((x) => x.id === id)?.status;
    await waitFor(async () => (await status(solo.id)) === "needs-review" && (await status(cross.id)) === "needs-review");
    // Ended: off the queue and into History.
    for (const id of [solo.id, cross.id]) expect((await t.api("POST", `/api/tasks/${id}/finish`)).status).toBe(200);

    const historyIds = async () => ((await t.api("GET", "/api/history")).body.items as { taskId: string }[]).map((h) => h.taskId);
    const usageIds = async () => ((await t.api("GET", "/api/stats/usage")).body.records as { taskId: string }[]).map((r) => r.taskId);
    expect(await historyIds()).toEqual(expect.arrayContaining([solo.id, cross.id]));
    expect(await usageIds()).toEqual(expect.arrayContaining([solo.id, cross.id]));

    expect((await t.api("PUT", "/api/visibility", { kind: "repo", id: secret.id, hidden: true })).status).toBe(200);
    expect(await historyIds()).toEqual([solo.id]);
    expect(await usageIds()).toContain(solo.id);
    expect(await usageIds()).not.toContain(cross.id);
    expect((await t.api("GET", `/api/tasks/${cross.id}/history`)).status).toBe(404);

    await t.api("PUT", "/api/visibility", { kind: "repo", id: secret.id, hidden: false });
    expect(await historyIds()).toEqual(expect.arrayContaining([solo.id, cross.id]));
    expect(await usageIds()).toContain(cross.id);
  });
});
