/**
 * One active machine at a time (cloud sync, "Take over here"): the machine you sign in on becomes the
 * active one and the others lock. Locked is enforced by the server: changes are refused (423),
 * nothing new starts (queued tasks, replies, fallbacks, issue polling), running tasks finish.
 * Signed out, nothing ever locks.
 */
import { execFileSync } from "node:child_process";
import { chmod, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CloudStatus, FirebaseConfig, TaskView } from "@my-ai-slaves/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { changesAnything } from "../src/http/lock-guard";
import { registerRoutes } from "../src/http/routes";
import { LoginService } from "../src/login/login-service";
import { createAdapters } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import { CloudSync, CONFIRMING_NOTE } from "../src/services/cloud/cloud-sync";
import { GithubIssueWatcher } from "../src/services/github-issues";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { QueueService } from "../src/services/queue-service";
import { RepoActions } from "../src/services/repo-actions";
import { RepoGit } from "../src/services/repo-git";
import { RepoService } from "../src/services/repo-service";
import { ScriptService } from "../src/services/script-service";
import { TerminalService } from "../src/services/terminal-service";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { WsHub } from "../src/ws/hub";
import { MemoryCloud, type MemoryCloudStore } from "./fixtures/memory-cloud";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const fixtures = resolve(fileURLToPath(new URL("./fixtures", import.meta.url)));
process.env.SLAVES_SSH_BIN = join(fixtures, "fake-ssh.mjs");

const CONFIG: FirebaseConfig = { apiKey: "test-key", authDomain: "test.firebaseapp.com", projectId: "test", appId: "1:2:web:3" };
const EMAIL = "me@example.com";
const PASSWORD = "correct horse";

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

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, timeoutMs = 15000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value as T;
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** Lets listener deliveries, transactions and debounced uploads land. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 25));
};

const apps: FastifyInstance[] = [];
const syncs: CloudSync[] = [];
const queues: QueueService[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const q of queues.splice(0)) await q.shutdown();
  for (const s of syncs.splice(0)) await s.shutdown();
  for (const a of apps.splice(0)) await a.close();
});

/** One install of the app, wired the way index.ts wires it, against the shared in-memory cloud. */
async function machine(cloud: MemoryCloud, kind: "mac" | "pc", host: string, options: { config?: boolean; queueReportMs?: number } = {}) {
  const claude = fakeCli("fake-claude");
  if (process.platform !== "win32") await chmod(claude, 0o755);
  const dir = await tempDir();
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger(), platform: kind === "mac" ? "darwin" : "win32" });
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
  const notifications: string[] = [];
  let store: MemoryCloudStore | null = null;
  const factory = vi.fn((config: FirebaseConfig, session: Parameters<MemoryCloud["factory"]>[1]) => {
    store = cloud.factory(config, session);
    return store;
  });
  const sync = new CloudSync({
    stores,
    accounts,
    repos,
    prompts,
    storeFactory: factory,
    busyRepoIds: () => queue.busyRepoIds(),
    runningTasks: () => queue.runningTasks(),
    onStatus: () => {},
    onLockChanged: (locked) => {
      void queue.tick();
      if (!locked) void issues.pollAll();
    },
    onNotify: (title) => notifications.push(title),
    onHoldChanged: (reason) => {
      void queue.tick();
      if (!reason) void issues.pollIfDue();
    },
    hostname: () => host,
    platform: kind === "mac" ? "darwin" : "win32",
    debounceMs: 5,
    queueReportMs: options.queueReportMs ?? 20,
    env: {},
  });
  queue.onRunEnded(() => sync.runEnded());
  queue.onRunsChanged(() => sync.runsChanged());
  queue.useMachineLock(() => sync.holdReason());
  issues.pauseWhile(() => sync.holdReason() !== null);
  stores.onQueueChangedElsewhere(() => sync.queueChanged());
  const app = Fastify({ logger: false });
  registerRoutes(app, { stores, accounts, repos, queue, assembler, adapters, logins, attachments, prompts, git, actions, scripts, terminals, issues, cloud: sync });
  await app.ready();
  apps.push(app);
  syncs.push(sync);
  queues.push(queue);
  await sync.prepare();
  await queue.init();
  await sync.init();
  if (options.config !== false) await sync.setConfig(CONFIG);
  const api = async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: unknown) => {
    const res = await app.inject({ method, url, payload: payload as object | undefined });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
  };
  return {
    dir,
    stores,
    accounts,
    repos,
    queue,
    issues,
    sync,
    api,
    factory,
    notifications,
    machineId: async () => (await stores.cloud.read()).machineId as string,
    store: () => store as unknown as MemoryCloudStore,
    lock: async () => (await sync.status()).lock,
    signIn: (create = false) => sync.signIn({ method: "password", email: EMAIL, password: PASSWORD, create }),
    task: async (id: string) => (await queue.list()).find((t) => t.id === id) as TaskView,
  };
}

describe("one active machine", () => {
  it("signing in on the PC locks the Mac; Take over here on the Mac locks the PC", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro.local");
    await mac.signIn(true);
    await settle();
    expect(await mac.lock()).toMatchObject({ locked: false, active: { machineId: await mac.machineId() } });

    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    const lease = cloud.all()["presence/active"] as Record<string, unknown>;
    expect(lease).toMatchObject({ machineId: await pc.machineId(), machineName: "LARGS-PC (PC)", platform: "win32", runningTasks: 0 });
    const macLock = await mac.lock();
    expect(macLock).toMatchObject({ locked: true, running: [], takeOverPending: false });
    // Named by kind + hostname, "since" from the server's clock (never a machine's).
    expect(macLock?.active).toMatchObject({ machineId: await pc.machineId(), name: "LARGS-PC (PC)", kind: "PC", since: lease.since });
    expect((await pc.lock())?.locked).toBe(false);
    // One notification (the window isn't the active one), no repeat.
    expect(mac.notifications).toEqual(["My AI Slaves is now active on your PC"]);
    expect(pc.notifications).toEqual([]);
    // The machine list shows which one is active.
    const machines = (await pc.sync.status()).machines;
    expect(machines.find((m) => m.active)?.name).toBe("LARGS-PC (PC)");
    expect(machines.map((m) => m.name).sort()).toEqual(["LARGS-PC (PC)", "Largs-MacBook-Pro (Mac)"]);

    const taken = await mac.api("POST", "/api/cloud/take-over");
    expect(taken.status).toBe(200);
    expect((taken.body as CloudStatus).lock?.locked).toBe(false);
    await settle();
    expect(await pc.lock()).toMatchObject({ locked: true, active: { name: "Largs-MacBook-Pro (Mac)", kind: "Mac" } });
    expect((await mac.lock())?.locked).toBe(false);
    expect(pc.notifications).toEqual(["My AI Slaves is now active on your Mac"]);
    expect(mac.notifications).toHaveLength(1);
  });

  it("a computer that got a new cloud id is listed once: its older entry is hidden, then retired when it checks in", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "macbook.local");
    await mac.signIn(true);
    await settle();
    // The PC's entry under an id it had before (e.g. given a new one over a cloud.json from the Mac).
    const [uid] = [...cloud.docs.keys()];
    const old = { name: "LARGS-PC (PC)", platform: "win32", runningTasks: 0, lastSeenAt: "2026-11-30T06:30:00+08:00" };
    cloud.write(uid as string, [{ path: "machines/old-pc-id", data: old }]);
    await settle();
    expect((await mac.sync.status()).machines.map((m) => m.name)).toEqual(["macbook (Mac)", "LARGS-PC (PC)"]);

    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    // Both entries exist in the cloud for a moment; the list shows the PC once, as the one seen now.
    const listed = (await mac.sync.status()).machines;
    expect(listed.map((m) => m.name)).toEqual(["macbook (Mac)", "LARGS-PC (PC)"]);
    expect(listed[1]?.id).toBe(await pc.machineId());
    // The PC retired its older entry; its own stays.
    expect(cloud.all()["machines/old-pc-id"]?.deleted).toBe(true);
    expect(cloud.all()[`machines/${await pc.machineId()}`]?.deleted).toBe(false);
    expect((await pc.sync.status()).machines.map((m) => m.name)).toEqual(["LARGS-PC (PC)", "macbook (Mac)"]);
  });

  it("two machines taking over at once: exactly one wins", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    const studio = await machine(cloud, "mac", "Studio");
    await studio.signIn();
    await settle();
    expect((await mac.lock())?.locked).toBe(true);
    expect((await pc.lock())?.locked).toBe(true);

    const [a, b] = await Promise.all([mac.api("POST", "/api/cloud/take-over"), pc.api("POST", "/api/cloud/take-over")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error).toMatch(/took over first/);
    await settle();
    const winner = a.status === 200 ? mac : pc;
    const other = a.status === 200 ? pc : mac;
    expect(cloud.all()["presence/active"]?.machineId).toBe(await winner.machineId());
    expect((await winner.lock())?.locked).toBe(false);
    expect((await other.lock())?.locked).toBe(true);
    expect((await studio.lock())?.locked).toBe(true);
  });

  it("locked: changes are refused with 423, reads and the cloud endpoints still work", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    const repo = await mac.repos.register(await makeGitRepo(mac.dir, "app"));
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    expect((await mac.lock())?.locked).toBe(true);

    const settings = (await mac.api("GET", "/api/settings")).body;
    const refused = [
      await mac.api("PUT", "/api/settings", { ...settings, updatedAt: undefined, basePrompt: "changed" }),
      await mac.api("POST", "/api/accounts", { id: "new", provider: "claude-code" }),
      await mac.api("POST", "/api/repos", { path: mac.dir }),
      await mac.api("PATCH", `/api/repos/${repo.id}`, { name: "Renamed" }),
      await mac.api("POST", "/api/prompts", { title: "t", body: "b" }),
      await mac.api("PUT", "/api/label-colors", { label: "x", color: "red" }),
      await mac.api("POST", "/api/tasks", { repo: repo.id, message: "hi" }),
      await mac.api("POST", `/api/repos/${repo.id}/git/pull`, {}),
      await mac.api("POST", `/api/repos/${repo.id}/git/commit`, { summary: "x" }),
      await mac.api("POST", `/api/repos/${repo.id}/scripts/run`, { script: "dev" }),
      await mac.api("POST", `/api/repos/${repo.id}/terminal/start`, { cols: 80, rows: 24 }),
      await mac.api("DELETE", `/api/repos/${repo.id}`),
      await mac.api("PUT", "/api/visibility", { repos: [], accounts: [] }),
      // A percent-encoded path still reaches the /api route (the router decodes it), so it is refused too.
      await mac.api("PUT", "/%61pi/visibility", { repos: [], accounts: [] }),
      await mac.api("PATCH", `/%61pi/repos/${repo.id}`, { name: "Renamed" }),
      await mac.api("PATCH", `/api/%72epos/${repo.id}`, { name: "Renamed" }),
    ];
    for (const res of refused) {
      expect(res.status).toBe(423);
      expect(res.body).toMatchObject({ locked: true });
      expect(res.body.error).toContain("LARGS-PC (PC)");
    }
    expect((await mac.stores.settings.read()).basePrompt).toBe(settings.basePrompt);
    expect((await mac.repos.get(repo.id)).name).toBe(repo.name);

    // Reads, the prompt preview and the cloud endpoints keep working.
    for (const url of ["/api/settings", "/api/tasks", "/api/repos", "/api/accounts", "/api/prompts", "/api/history", "/api/cloud/status"]) {
      expect((await mac.api("GET", url)).status).toBe(200);
    }
    expect((await mac.api("POST", "/api/prompt/preview", { repo: repo.id, message: "hello" })).status).toBe(200);
    expect((await mac.api("POST", "/api/cloud/sync")).status).toBe(200);

    // Signing out unlocks at once: local-only again, local data kept, the PC's lease left as it is.
    const out = await mac.api("POST", "/api/cloud/sign-out");
    expect(out.status).toBe(200);
    expect(out.body.lock).toBeUndefined();
    expect((await mac.api("PATCH", `/api/repos/${repo.id}`, { name: "Renamed" })).status).toBe(200);
    expect(cloud.all()["presence/active"]?.machineId).toBe(await pc.machineId());
    expect((await pc.lock())?.locked).toBe(false);
  });

  it("locked: the running task finishes; queued tasks, replies, fallbacks and issue polling wait until Take over here", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    const hold = join(mac.dir, "release");
    process.env.FAKE_HOLD_FILE = hold;
    await mac.accounts.create("work", "claude-code");
    await mac.accounts.create("spare", "claude-code");
    const a = await mac.repos.register(await makeGitRepo(mac.dir, "app"));
    const b = await mac.repos.register(await makeGitRepo(mac.dir, "lib"));
    for (const r of [a, b]) await mac.repos.update(r.id, { accountChain: ["work", "spare"] });
    await mac.signIn(true);
    await settle();

    // Done before the lock: a task to reply to later.
    const reviewed = await mac.queue.create({ repo: b.id, message: "first" });
    await waitFor(async () => (await mac.task(reviewed.id))?.status === "needs-review");
    // Running when the lock comes: it hits a limit on "work" once released (a fallback to "spare").
    const running = await mac.queue.create({ repo: a.id, message: "HOLD LIMIT:work" });
    await waitFor(async () => (await mac.task(running.id))?.status === "running");
    const queued = await mac.queue.create({ repo: a.id, message: "queued behind it" });
    // Issue polling is on for the repo.
    await mac.stores.settings.update((st) => {
      st.githubIssuePolling = true;
    });
    await mac.repos.update(b.id, { githubIssues: { mode: "any" } });
    const poll = vi.spyOn(GithubIssueWatcher.prototype as unknown as { poll: () => Promise<void> }, "poll").mockResolvedValue();

    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    const lock = await mac.lock();
    expect(lock).toMatchObject({ locked: true, running: [{ id: running.id }] });
    // The other way round: the PC's lease shows the Mac's running task (for the take-over warning).
    expect((await pc.sync.status()).machines.find((m) => m.name.includes("Mac"))?.runningTasks).toBe(1);

    // A reply asked for while locked (through the service; the API refuses it) waits too.
    await mac.queue.reply(reviewed.id, "follow up");
    await mac.issues.pollAll();
    await mac.issues.pollIfDue();
    expect(poll).not.toHaveBeenCalled();

    // Released: the run ends (limit on "work"), and its fallback doesn't start while locked.
    await writeFile(hold, "go");
    await waitFor(async () => (await mac.task(running.id))?.status === "pending");
    await settle();
    await new Promise((r) => setTimeout(r, 300));
    for (const id of [running.id, queued.id, reviewed.id]) {
      const t = await mac.task(id);
      expect(t.status).toBe("pending");
      expect(t.waitingNote ?? "").toContain("active on LARGS-PC (PC)");
    }
    expect((await mac.lock())?.running).toEqual([]);
    await waitFor(async () => (await pc.sync.status()).machines.find((m) => m.name.includes("Mac"))?.runningTasks === 0);

    // Take over here: everything waiting runs (the fallback on "spare").
    expect((await mac.api("POST", "/api/cloud/take-over")).status).toBe(200);
    for (const id of [running.id, queued.id, reviewed.id]) {
      await waitFor(async () => (await mac.task(id))?.status === "needs-review", 20000);
    }
    expect((await mac.task(running.id)).currentAccount).toBe("spare");
    await waitFor(async () => poll.mock.calls.length > 0);
  }, 60000);

  it("writes runningTasks only when the number of running tasks changes", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    const hold = join(mac.dir, "release");
    process.env.FAKE_HOLD_FILE = hold;
    await mac.accounts.create("work", "claude-code");
    await mac.accounts.create("spare", "claude-code");
    const a = await mac.repos.register(await makeGitRepo(mac.dir, "app"));
    const b = await mac.repos.register(await makeGitRepo(mac.dir, "lib"));
    await mac.repos.update(a.id, { accountChain: ["work"] });
    await mac.repos.update(b.id, { accountChain: ["spare"] });
    await mac.signIn(true);
    await settle();
    const id = await mac.machineId();
    const counts = () => cloud.writes.filter((w) => w.path === `machines/${id}` && "runningTasks" in w.data).map((w) => w.data.runningTasks);
    expect(counts()).toEqual([0]);

    const one = await mac.queue.create({ repo: a.id, message: "HOLD one" });
    const two = await mac.queue.create({ repo: b.id, message: "HOLD two" });
    await waitFor(async () => (await mac.task(one.id))?.status === "running" && (await mac.task(two.id))?.status === "running");
    await settle();
    // Nothing changed: nothing written.
    for (let i = 0; i < 5; i++) mac.sync.runsChanged();
    await settle();
    expect(counts()).toEqual([0, 1, 2]);
    expect(cloud.all()["presence/active"]?.runningTasks).toBe(2);

    await writeFile(hold, "go");
    await waitFor(async () => (await mac.task(one.id))?.status === "needs-review" && (await mac.task(two.id))?.status === "needs-review");
    await settle();
    const all = counts();
    expect(all.at(-1)).toBe(0);
    for (let i = 1; i < all.length; i++) expect(all[i]).not.toBe(all[i - 1]);
    expect(cloud.all()["presence/active"]?.runningTasks).toBe(0);
  }, 30000);

  it("signed out: no lease is read, nothing is locked, no 423", async () => {
    const cloud = new MemoryCloud();
    // Never configured, and configured but never signed in.
    for (const config of [false, true]) {
      const m = await machine(cloud, "mac", "Largs-MacBook-Pro", { config });
      expect(m.sync.isLocked()).toBe(false);
      expect((await m.sync.status()).lock).toBeUndefined();
      const settings = (await m.api("GET", "/api/settings")).body;
      expect((await m.api("PUT", "/api/settings", { ...settings, updatedAt: undefined, basePrompt: "x" })).status).toBe(200);
      expect((await m.api("POST", "/api/cloud/take-over")).status).toBe(409);
      m.sync.runsChanged();
      await settle();
      expect(m.factory).not.toHaveBeenCalled();
    }
    expect(cloud.transactions).toBe(0);
    expect(cloud.writes).toEqual([]);
  });

  it("offline while locked: Take over here waits and is applied once Firebase is back", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    expect((await mac.lock())?.locked).toBe(true);

    mac.store().goOffline();
    const pending = await mac.api("POST", "/api/cloud/take-over");
    expect(pending.status).toBe(200);
    expect(pending.body.lock).toMatchObject({ locked: true, takeOverPending: true, offline: true });
    // It asked for a fresh connection instead of waiting out Firestore's reconnect backoff.
    expect(mac.store().reconnects).toBe(1);
    const settings = (await mac.api("GET", "/api/settings")).body;
    expect((await mac.api("PUT", "/api/settings", { ...settings, updatedAt: undefined })).status).toBe(423);
    expect(cloud.all()["presence/active"]?.machineId).toBe(await pc.machineId());

    mac.store().goOnline();
    await settle();
    expect(cloud.all()["presence/active"]?.machineId).toBe(await mac.machineId());
    expect(await mac.lock()).toMatchObject({ locked: false, takeOverPending: false });
    expect((await pc.lock())?.locked).toBe(true);
  });

  it("Take over here while the connection is in backoff reconnects at once and takes over", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();

    // Online: a take over never says Firebase is unreachable, and needs no reconnect.
    expect((await mac.lock())?.offline).toBe(false);
    mac.store().goOffline();
    mac.store().reconnectBringsBack = true;
    expect((await mac.api("POST", "/api/cloud/take-over")).status).toBe(200);
    await settle();
    expect(mac.store().reconnects).toBe(1);
    expect(cloud.all()["presence/active"]?.machineId).toBe(await mac.machineId());
    expect(await mac.lock()).toMatchObject({ locked: false, takeOverPending: false, offline: false });
  });

  it("coming back to the window while offline reconnects once (not on every focus)", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    await settle();
    mac.store().goOffline();
    mac.sync.setWindowActive(true);
    mac.sync.setWindowActive(false);
    mac.sync.setWindowActive(true);
    expect(mac.store().reconnects).toBe(1);
    mac.store().goOnline();
    mac.sync.setWindowActive(true);
    expect(mac.store().reconnects).toBe(1);
  });

  it("offline while active: stays usable; if another machine took over meanwhile, it locks on reconnect and its offline edits still sync", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();

    pc.store().goOffline();
    const settings = (await pc.api("GET", "/api/settings")).body;
    const saved = await pc.api("PUT", "/api/settings", { ...settings, updatedAt: undefined, basePrompt: "written offline" });
    expect(saved.status).toBe(200);
    await settle();
    expect((await pc.lock())?.locked).toBe(false);

    await mac.api("POST", "/api/cloud/take-over");
    await settle();
    expect((await pc.lock())?.locked).toBe(false); // it can't know yet

    pc.store().goOnline();
    await settle();
    expect(await pc.lock()).toMatchObject({ locked: true, active: { name: "Largs-MacBook-Pro (Mac)" } });
    // The edit made while it was the active one syncs (newest wins), though it is locked now.
    expect((await pc.api("POST", "/api/cloud/sync")).status).toBe(200);
    await settle();
    expect(cloud.all()["settings/general"]?.basePrompt).toBe("written offline");
    await waitFor(async () => (await mac.stores.settings.read()).basePrompt === "written offline");
  });

  it("starts locked with a saved login when another machine was active last, before the queue runs anything", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    // The Mac restarts while Firebase is unreachable: the last known state holds.
    const again = new CloudSync({
      stores: mac.stores,
      accounts: mac.accounts,
      repos: mac.repos,
      prompts: new PromptLibrary(mac.stores),
      storeFactory: () => new Promise(() => {}),
      busyRepoIds: () => new Set(),
      onStatus: () => {},
      platform: "darwin",
      env: {},
    });
    syncs.push(again);
    await again.prepare();
    expect(again.isLocked()).toBe(true);
    expect(again.lockedReason()).toContain("LARGS-PC (PC)");
  });

  it("leaves no timer running while signed in and idle", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    expect(mac.sync.debug.timers).toBe(0);
    expect(pc.sync.debug.timers).toBe(0);
    const transactions = cloud.transactions;
    const writes = cloud.writes.length;
    await new Promise((r) => setTimeout(r, 300));
    // No heartbeat: nothing is read or written while nothing happens.
    expect(cloud.transactions).toBe(transactions);
    expect(cloud.writes.length).toBe(writes);
  });
});

describe("stale shared queue", () => {
  /** A runnable repo on this machine (the fake CLI answers at once). */
  async function runnableRepo(m: Awaited<ReturnType<typeof machine>>) {
    await m.accounts.create("work", "claude-code");
    const repo = await m.repos.register(await makeGitRepo(m.dir, "app"));
    await m.repos.update(repo.id, { accountChain: ["work"] });
    return repo;
  }

  /** queue.json changed by hand / by the cloud drive (outside this server): `writes` set as given. */
  async function deliverQueue(m: Awaited<ReturnType<typeof machine>>, writes: Record<string, number>) {
    const file = m.stores.paths.queue;
    const raw = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    raw.writes = { ...(raw.writes as Record<string, number> | undefined), ...writes };
    await writeFile(file, `${JSON.stringify(raw, null, 2)}\n`);
    await new Promise((r) => setTimeout(r, 20));
    await m.stores.queue.read(); // what the folder watch / a re-check does
  }

  it("counts this machine's queue writes in queue.json and reports them once after a burst; signed out, nothing is counted", async () => {
    const cloud = new MemoryCloud();
    const out = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await out.stores.queue.update((q) => {
      q.nextTaskNumber += 1;
    });
    expect((await out.stores.queue.read()).writes).toBeUndefined();

    // A report delay well past how long the burst takes, even on a slow CI runner (20ms isn't).
    const mac = await machine(cloud, "mac", "Other-Mac", { queueReportMs: 1000 });
    await mac.signIn(true);
    await settle();
    const id = await mac.machineId();
    const before = (await mac.stores.queue.read()).writes?.[id] ?? 0;
    // Any write made while signing in is reported first, so the burst starts its own report.
    if (before > 0) await waitFor(async () => cloud.all()[`machines/${id}`]?.queueWrites === before);
    const reportsBefore = cloud.writes.filter((w) => w.path === `machines/${id}` && "queueWrites" in w.data).length;
    for (let i = 0; i < 3; i++) {
      await mac.stores.queue.update((q) => {
        q.nextTaskNumber += 1;
      });
    }
    expect((await mac.stores.queue.read()).writes?.[id]).toBe(before + 3);
    await waitFor(async () => cloud.all()[`machines/${id}`]?.queueWrites === before + 3);
    await settle();
    const reports = cloud.writes.filter((w) => w.path === `machines/${id}` && "queueWrites" in w.data).length;
    expect(reports - reportsBefore).toBe(1);
  });

  it("taking over with a folder missing the other computer's queue writes waits until they arrive", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    const repo = await runnableRepo(mac);
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    const pcId = await pc.machineId();
    // The PC works: its writes are counted and reported…
    for (let i = 0; i < 5; i++) {
      await pc.stores.queue.update((q) => {
        q.nextTaskNumber += 1;
      });
    }
    const pcCount = (await pc.stores.queue.read()).writes?.[pcId] as number;
    await waitFor(async () => cloud.all()[`machines/${pcId}`]?.queueWrites === pcCount);
    // …but the Mac's copy of the shared folder only has an older one of them (the cloud drive is behind).
    await deliverQueue(mac, { [pcId]: pcCount - 3 });

    const taken = await mac.api("POST", "/api/cloud/take-over");
    expect(taken.status).toBe(200);
    const lock = await waitFor(async () => {
      const l = await mac.lock();
      return l?.catchingUp ? l : null;
    });
    expect(lock).toMatchObject({ locked: false, catchingUp: { machineId: pcId, name: "LARGS-PC (PC)", kind: "PC" } });
    const refused = await mac.api("POST", "/api/tasks", { repo: repo.id, message: "do it" });
    expect(refused.status).toBe(423);
    expect(refused.body.error).toBe("Waiting for LARGS-PC (PC)'s latest queue changes to reach this data folder.");
    // A task queued through the service (not the page) waits too.
    const task = await mac.queue.create({ repo: repo.id, message: "do it" });
    await settle();
    expect((await mac.task(task.id)).status).toBe("pending");

    // The PC's last write reaches the folder: the wait ends by itself and the queue runs.
    await deliverQueue(mac, { [pcId]: pcCount });
    await waitFor(async () => !(await mac.lock())?.catchingUp);
    await waitFor(async () => (await mac.task(task.id))?.status === "needs-review");
  });

  it("Use this copy anyway ends the wait; a normal hand-over never waits; the other computer writing after the take over starts no wait", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    const pcId = await pc.machineId();
    const bump = () =>
      pc.stores.queue.update((q) => {
        q.nextTaskNumber += 1;
      });
    await bump();
    await bump();
    let pcCount = (await pc.stores.queue.read()).writes?.[pcId] as number;
    await waitFor(async () => cloud.all()[`machines/${pcId}`]?.queueWrites === pcCount);
    await deliverQueue(mac, { [pcId]: pcCount - 1 });
    await mac.api("POST", "/api/cloud/take-over");
    await waitFor(async () => (await mac.lock())?.catchingUp);
    const used = await mac.api("POST", "/api/cloud/use-local-queue");
    expect(used.status).toBe(200);
    expect((used.body as CloudStatus).lock?.catchingUp).toBeUndefined();
    expect((await mac.api("PUT", "/api/tasks/order", { ids: [] })).status).toBe(200);

    // Normal hand-over: the PC takes over and its folder already has every Mac write.
    const macId = await mac.machineId();
    await mac.stores.queue.update((q) => {
      q.nextTaskNumber += 1;
    });
    const macCount = (await mac.stores.queue.read()).writes?.[macId] as number;
    await waitFor(async () => cloud.all()[`machines/${macId}`]?.queueWrites === macCount);
    await deliverQueue(pc, { [macId]: macCount });
    await pc.api("POST", "/api/cloud/take-over");
    await settle();
    expect((await pc.lock())?.catchingUp).toBeUndefined();

    // The Mac takes over again (its folder has the PC's writes); later the PC writes again (a run ending there).
    pcCount = (await pc.stores.queue.read()).writes?.[pcId] as number;
    await waitFor(async () => cloud.all()[`machines/${pcId}`]?.queueWrites === pcCount);
    await deliverQueue(mac, { [pcId]: pcCount });
    await mac.api("POST", "/api/cloud/take-over");
    await settle();
    expect((await mac.lock())?.catchingUp).toBeUndefined();
    await bump();
    await waitFor(async () => (cloud.all()[`machines/${pcId}`]?.queueWrites as number) > pcCount);
    await settle();
    expect((await mac.lock())?.catchingUp).toBeUndefined();
  });

  it("a computer with its own data folder (it never wrote this folder's queue) is never waited for", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    const pcId = await pc.machineId();
    await pc.stores.queue.update((q) => {
      q.nextTaskNumber += 1;
    });
    await waitFor(async () => typeof cloud.all()[`machines/${pcId}`]?.queueWrites === "number");
    await mac.api("POST", "/api/cloud/take-over");
    await settle();
    expect((await mac.lock())?.catchingUp).toBeUndefined();
  });

  it("waking after the PC took over: nothing starts and no issue is polled before the lease is read, then it is locked", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    const repo = await runnableRepo(mac);
    await mac.stores.settings.update((st) => {
      st.githubIssuePolling = true;
    });
    await mac.repos.update(repo.id, { githubIssues: { mode: "any" } });
    const poll = vi.spyOn(GithubIssueWatcher.prototype as unknown as { poll: () => Promise<void> }, "poll").mockResolvedValue();
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", "LARGS-PC");
    await pc.signIn();
    await settle();
    await mac.api("POST", "/api/cloud/take-over");
    await settle();
    expect((await mac.lock())?.locked).toBe(false);

    // The Mac sleeps: its connection dies without anyone noticing, and the PC takes over meanwhile.
    mac.store().dropSilently();
    await pc.api("POST", "/api/cloud/take-over");
    await settle();
    expect((await mac.lock())?.locked).toBe(false); // it can't know

    // The Mac wakes. Firebase isn't reachable yet (the network is coming back).
    poll.mockClear();
    mac.sync.resumed();
    expect(mac.sync.holdReason()).toBe(CONFIRMING_NOTE);
    expect(mac.sync.lockedReason()).toBeNull(); // edits still work
    expect(mac.store().reconnects).toBeGreaterThan(0);
    const task = await mac.queue.create({ repo: repo.id, message: "do it" });
    await mac.issues.pollIfDue();
    await settle();
    expect((await mac.task(task.id)).status).toBe("pending");
    expect((await mac.task(task.id)).waitingNote).toBe(CONFIRMING_NOTE);
    expect(poll).not.toHaveBeenCalled();

    // Back online: the lease is read, the Mac is locked, and still nothing started.
    mac.store().goOnline();
    await waitFor(async () => (await mac.lock())?.locked);
    await settle();
    expect((await mac.task(task.id)).status).toBe("pending");
    expect(poll).not.toHaveBeenCalled();
  });

  it("waking still the active machine: the lease is read again, then the queue and issue polling go on", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    const repo = await runnableRepo(mac);
    await mac.signIn(true);
    await settle();
    const reads = mac.store().leaseReads;
    mac.sync.resumed();
    expect(mac.sync.holdReason()).toBe(CONFIRMING_NOTE);
    await waitFor(async () => mac.sync.holdReason() === null);
    expect(mac.store().leaseReads).toBe(reads + 1);
    const task = await mac.queue.create({ repo: repo.id, message: "do it" });
    await waitFor(async () => (await mac.task(task.id))?.status === "needs-review");
  });

  it("restarting offline as the active machine: edits are allowed, nothing starts until the lease is read or the wait runs out", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", "Largs-MacBook-Pro");
    await mac.signIn(true);
    await settle();
    const again = new CloudSync({
      stores: mac.stores,
      accounts: mac.accounts,
      repos: mac.repos,
      prompts: new PromptLibrary(mac.stores),
      storeFactory: () => new Promise(() => {}),
      busyRepoIds: () => new Set(),
      onStatus: () => {},
      platform: "darwin",
      confirmWaitMs: 200,
      env: {},
    });
    syncs.push(again);
    await again.prepare();
    expect(again.isLocked()).toBe(false);
    expect(again.lockedReason()).toBeNull();
    expect(again.holdReason()).toBe(CONFIRMING_NOTE);
    // Firebase never answers: after the wait the last known state (active here) counts.
    await waitFor(async () => again.holdReason() === null);
    expect(again.debug.timers).toBe(0);
  });
});

describe("lock guard (pure)", () => {
  it("refuses changes, never reads or the way out of the lock", () => {
    expect(changesAnything("PUT", "/api/settings")).toBe(true);
    expect(changesAnything("POST", "/api/tasks/abc/reply")).toBe(true);
    expect(changesAnything("DELETE", "/api/prompts/x?y=1")).toBe(true);
    expect(changesAnything("GET", "/api/settings")).toBe(false);
    expect(changesAnything("POST", "/api/cloud/take-over")).toBe(false);
    expect(changesAnything("POST", "/api/cloud/sign-out")).toBe(false);
    expect(changesAnything("POST", "/api/prompt/preview")).toBe(false);
    expect(changesAnything("GET", "/ws")).toBe(false);
    // Encoded paths: decided from the matched route, else from the decoded path.
    expect(changesAnything("PUT", "/%61pi/visibility")).toBe(true);
    expect(changesAnything("POST", "/%61pi/tasks/x/cancel", "/api/tasks/:id/cancel")).toBe(true);
    expect(changesAnything("POST", "/%61pi/cloud/take-over", "/api/cloud/take-over")).toBe(false);
    expect(changesAnything("POST", "/%E0%A4%A")).toBe(false);
  });
});
