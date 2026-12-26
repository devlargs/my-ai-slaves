/**
 * Cloud sync is optional: signed out (no Firebase config, or nobody signed in), and for data folders
 * from before sync, the app is exactly the one it was. See CLAUDE.md, "Cloud sync is optional".
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, cp, mkdir, readdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CloudFile, CloudSessionFile, type FirebaseConfig } from "@my-ai-slaves/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerRoutes } from "../src/http/routes";
import { LoginService } from "../src/login/login-service";
import { createAdapters } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import type { CloudStore, CloudStoreFactory, SessionStorage } from "../src/services/cloud/cloud-store";
import { CloudSync } from "../src/services/cloud/cloud-sync";
import { GithubIssueWatcher } from "../src/services/github-issues";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { QueueService } from "../src/services/queue-service";
import { RepoActions } from "../src/services/repo-actions";
import { RepoGit } from "../src/services/repo-git";
import { RepoService } from "../src/services/repo-service";
import { saveSettings } from "../src/services/settings";
import { ScriptService } from "../src/services/script-service";
import { TerminalService } from "../src/services/terminal-service";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { WsHub } from "../src/ws/hub";
import { MemoryCloud, type MemoryCloudStore } from "./fixtures/memory-cloud";
import { AccountsFile as OldAccountsFile } from "./fixtures/pre-sync-schemas/accounts";
import { PromptsFile as OldPromptsFile } from "./fixtures/pre-sync-schemas/prompts";
import { KnowledgeFile as OldKnowledgeFile, ReposFile as OldReposFile } from "./fixtures/pre-sync-schemas/repos";
import { SettingsFile as OldSettingsFile } from "./fixtures/pre-sync-schemas/settings";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const fixtures = resolve(fileURLToPath(new URL("./fixtures", import.meta.url)));
const PRE_SYNC = join(fixtures, "pre-sync-data");
const SRC = resolve(fileURLToPath(new URL("../src", import.meta.url)));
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

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, timeoutMs = 10000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value as T;
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 25));
};

/** Every file under `dir` (relative path → contents + mtime), to prove nothing was written. */
async function snapshot(dir: string): Promise<Record<string, { text: string; mtimeMs: number }>> {
  const out: Record<string, { text: string; mtimeMs: number }> = {};
  const walk = async (d: string) => {
    for (const entry of await readdir(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) await walk(full);
      else out[relative(dir, full).split("\\").join("/")] = { text: await readFile(full, "utf8"), mtimeMs: (await stat(full)).mtimeMs };
    }
  };
  await walk(dir);
  return out;
}

/** The whole server as index.ts wires it (no listening socket: requests go through inject). */
async function server(dataDir: string, options: { factory?: CloudStoreFactory; env?: NodeJS.ProcessEnv; realLogins?: boolean } = {}) {
  const { stores } = await openDataStores({ dataDir, logger: memoryLogger() });
  const adapters = createAdapters();
  // No CLI is asked unless a test runs tasks (the fake CLIs then say "logged in").
  if (!options.realLogins) for (const id of ["claude-code", "cursor-agent"] as const) {
    Object.assign(adapters[id], { checkAuth: async () => ({ state: "logged-out", email: null, plan: null }) });
  }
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
  const factory = vi.fn<CloudStoreFactory>(options.factory ?? (() => Promise.reject(new Error("Firebase must not load"))));
  const cloud = new CloudSync({
    stores,
    accounts,
    repos,
    prompts,
    storeFactory: factory,
    busyRepoIds: () => queue.busyRepoIds(),
    onStatus: () => {},
    env: options.env ?? {},
    debounceMs: 5,
    retryBaseMs: 20,
  });
  queue.onRunEnded(() => cloud.runEnded());
  const app: FastifyInstance = Fastify({ logger: false });
  registerRoutes(app, { stores, accounts, repos, queue, assembler, adapters, logins, attachments, prompts, git, actions, scripts, terminals, issues, cloud });
  await app.ready();
  const api = async (method: "GET" | "POST" | "PUT", url: string, payload?: unknown) => {
    const res = await app.inject({ method, url, payload: payload as object | undefined });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
  };
  return { stores, accounts, repos, queue, cloud, factory, app, api };
}

async function copyPreSync(): Promise<string> {
  const dataDir = join(await tempDir(), "data");
  await cp(PRE_SYNC, dataDir, { recursive: true });
  // A folder made on this computer: configDir is `join("cli-config", id)`, so `cli-config\id` on a PC.
  // The fixture's `/` would make a PC open it as a Mac's folder (its own part in `.data/windows/`).
  const file = join(dataDir, "accounts.json");
  const data = JSON.parse(await readFile(file, "utf8")) as { accounts: { id: string; host: string | null; configDir: string }[] };
  for (const a of data.accounts) if (!a.host) a.configDir = join("cli-config", a.id);
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
  return dataDir;
}

/** A data file as the app writes it. */
const dataFile = (value: object) => `${JSON.stringify({ schemaVersion: 1, ...value }, null, 2)}\n`;

const json = async (file: string) => {
  const { schemaVersion: _v, ...rest } = JSON.parse(await readFile(file, "utf8"));
  return rest;
};

const apps: FastifyInstance[] = [];
const syncs: CloudSync[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const s of syncs.splice(0)) await s.shutdown();
  for (const a of apps.splice(0)) await a.close();
});

async function track<T extends { app: FastifyInstance; cloud: CloudSync }>(s: Promise<T>): Promise<T> {
  const value = await s;
  apps.push(value.app);
  syncs.push(value.cloud);
  return value;
}

describe("cloud sync is optional: signed out, the app is the one you had", () => {
  it("never imports the Firebase SDK at startup: only cloud/firebase-store.ts uses it, and only through import()", async () => {
    const files: string[] = [];
    const walk = async (d: string) => {
      for (const e of await readdir(d, { withFileTypes: true })) {
        if (e.isDirectory()) await walk(join(d, e.name));
        else if (e.name.endsWith(".ts")) files.push(join(d, e.name));
      }
    };
    await walk(SRC);
    for (const file of files) {
      const text = await readFile(file, "utf8");
      const rel = relative(SRC, file).split("\\").join("/");
      if (rel !== "services/cloud/firebase-store.ts") expect(text, rel).not.toMatch(/from "(@firebase\/|firebase)/);
      // Static imports of the store (the one module that loads Firebase) would load it at startup.
      expect(text, rel).not.toMatch(/^import [^;]*from "[^"]*firebase-store"/m);
    }
    expect(await readFile(join(SRC, "index.ts"), "utf8")).toContain('import("./services/cloud/firebase-store")');
  });

  it("starts a pre-sync data folder with no Firebase config: nothing loaded, no timer, no file written", async () => {
    const dataDir = await copyPreSync();
    const before = await snapshot(dataDir);
    const s = await track(server(dataDir));
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    await s.cloud.init();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();

    const status = await s.api("GET", "/api/cloud/status");
    expect(status.status).toBe(200);
    expect(status.body).toMatchObject({ state: "signed-out", email: null, error: null, config: null, pathMissing: { count: 0, firstRepoId: null } });

    // The old data, through the API, as it is in the files.
    const repos = (await s.api("GET", "/api/repos")).body;
    const file = await json(join(dataDir, "repos.json"));
    expect(repos).toHaveLength(1);
    const { availability, needsPath, ...repo } = repos[0];
    expect(repo).toEqual(file.repos[0]);
    expect(needsPath).toBe(false);
    expect(availability.state).not.toBe("path-missing");
    expect((await s.repos.checkAvailability(file.repos[0])).state).toBe("unreachable"); // its folder is gone, as before sync
    expect((await s.api("GET", "/api/label-colors")).body).toEqual(file.labelColors);

    const accounts = (await s.api("GET", "/api/accounts")).body;
    const accountsFile = (await json(join(dataDir, "accounts.json"))).accounts;
    expect(accounts.map((a: { id: string }) => a.id)).toEqual(["work"]); // "cursor" is hidden
    expect(accounts[0]).toMatchObject({ ...accountsFile[0], blocked: null });
    expect((await s.api("GET", "/api/settings")).body).toEqual(await json(join(dataDir, "settings.json")));
    expect((await s.api("GET", "/api/prompts")).body).toMatchObject((await json(join(dataDir, "prompts.json"))).prompts);
    expect((await s.api("GET", "/api/repos/app/prompts")).body).toMatchObject((await json(join(dataDir, "knowledge", "app.json"))).prompts);

    // The cloud endpoints answer signed out, never with a 500.
    expect((await s.api("POST", "/api/cloud/sync")).status).toBe(409);
    expect((await s.api("POST", "/api/cloud/choice", { choice: "merge" })).status).toBe(409);
    const out = await s.api("POST", "/api/cloud/sign-out");
    expect(out.status).toBe(200);
    expect(out.body.state).toBe("signed-out");
    expect((await s.api("POST", "/api/cloud/sign-in", { email: EMAIL, password: PASSWORD })).status).toBe(400); // no config yet

    await settle();
    expect(s.factory).not.toHaveBeenCalled();
    // Not one file was rewritten or added (no cloud.json, no cloud-session.json).
    expect(await snapshot(dataDir)).toEqual(before);
    expect(existsSync(join(dataDir, "cloud.json"))).toBe(false);
    expect(existsSync(join(dataDir, "cloud-session.json"))).toBe(false);
  });

  it("a config but nobody signed in, or the env config removed after a sign-in: signed out, no Firebase", async () => {
    const dataDir = await copyPreSync();
    // Left over from an earlier sign-in on this machine: a repo that needed its path here.
    await writeFile(
      join(dataDir, "cloud.json"),
      dataFile(CloudFile.parse({ machineId: "mac-1234567", machineName: "Mac", firebase: CONFIG, needsPath: ["app"] })),
    );
    let s = await track(server(dataDir));
    await s.cloud.init();
    expect(s.factory).not.toHaveBeenCalled();
    const [repo] = (await s.api("GET", "/api/repos")).body;
    expect(repo.needsPath).toBe(false);
    expect(repo.availability.state).not.toBe("path-missing");
    expect((await s.repos.checkAvailability(await s.repos.get("app"))).state).toBe("unreachable");
    expect(s.repos.availabilityOf("app")?.state).toBe("unreachable");
    expect((await s.api("GET", "/api/cloud/status")).body).toMatchObject({ state: "signed-out", pathMissing: { count: 0 } });

    // A saved login, but the config came from env vars that are gone now: signed out, data kept.
    await writeFile(join(dataDir, "cloud.json"), dataFile(CloudFile.parse({ machineId: "mac-1234567", machineName: "Mac" })));
    await writeFile(join(dataDir, "cloud-session.json"), dataFile(CloudSessionFile.parse({ entries: { user: { uid: "u" } } })));
    const before = await snapshot(dataDir);
    s = await track(server(dataDir));
    await s.cloud.init();
    expect(s.factory).not.toHaveBeenCalled();
    expect((await s.cloud.status()).state).toBe("signed-out");
    const after = await snapshot(dataDir);
    expect(Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]))).toEqual([]);
  });

  it("corrupt cloud files are backed up and the app starts signed out", async () => {
    const dataDir = await copyPreSync();
    await writeFile(join(dataDir, "cloud.json"), "{ not json");
    await writeFile(join(dataDir, "cloud-session.json"), '{"entries": 12}');
    const s = await track(server(dataDir, { env: { SLAVES_FIREBASE_API_KEY: "k", SLAVES_FIREBASE_AUTH_DOMAIN: "d", SLAVES_FIREBASE_PROJECT_ID: "p", SLAVES_FIREBASE_APP_ID: "a" } }));
    expect(s.stores.recoveries.map((r) => r.file).sort()).toEqual([join(dataDir, "cloud-session.json"), join(dataDir, "cloud.json")].sort());
    await s.cloud.init();
    expect(s.factory).not.toHaveBeenCalled();
    expect((await s.cloud.status()).state).toBe("signed-out");
    const names = await readdir(dataDir);
    expect(names.some((n) => n.startsWith("cloud.json.corrupt-"))).toBe(true);
    expect(names.some((n) => n.startsWith("cloud-session.json.corrupt-"))).toBe(true);
    // Like a folder that never used sync: the files only come back once you do.
    expect(names).not.toContain("cloud.json");
    expect(names).not.toContain("cloud-session.json");
    expect((await s.api("GET", "/api/repos")).body).toHaveLength(1);
  });
});

describe("signing out", () => {
  it("stops all cloud traffic, deletes cloud-session.json, keeps local data, and is the never-signed-in app again", async () => {
    const cloud = new MemoryCloud();
    let store: MemoryCloudStore | null = null;
    const dataDir = join(await tempDir(), "data");
    const s = await track(
      server(dataDir, {
        factory: async (config, session) => {
          store = cloud.factory(config, session);
          return store;
        },
      }),
    );
    await s.cloud.init();
    const repoDir = await makeGitRepo(join(dataDir, ".."), "app");
    await s.repos.register(repoDir);
    await s.cloud.setConfig(CONFIG);
    await s.cloud.signIn({ method: "password", email: EMAIL, password: PASSWORD, create: true });
    await settle();
    expect(existsSync(s.stores.paths.cloudSession)).toBe(true);
    // Another machine brought a repo with no folder here.
    cloud.write("uid-1", [{ path: "repos/other", data: { name: "other", host: null, paths: { pc: "C:\\dev\\other" }, defaultBranch: "main", deleted: false, updatedAt: "2026-11-30T12:00:00+08:00", updatedBy: "pc" } }]);
    // The repo lands in repos.json first and its needsPath in cloud.json just after: wait for both.
    await waitFor(async () => (await s.repos.list()).find((r) => r.id === "other" && r.needsPath));
    expect((await s.repos.checkAvailability(await s.repos.get("other"))).state).toBe("path-missing");
    expect((await s.cloud.status()).pathMissing.count).toBe(1);

    await s.cloud.signOut();
    const writes = cloud.writes.length;
    const local = await snapshot(dataDir);
    expect(existsSync(s.stores.paths.cloudSession)).toBe(false);
    expect((await s.cloud.status()).state).toBe("signed-out");

    // Edits after signing out stay local: nothing is uploaded, nothing listens.
    await saveSettings(s.stores, { ...(await s.stores.settings.read()), basePrompt: "local only" });
    await (await s.repos.prompts("app")).create("Rules", "LOCAL", { default: true });
    cloud.write("uid-1", [{ path: "prompts/library", data: { prompts: [], deleted: false, updatedAt: "2026-12-30T12:00:00+08:00", updatedBy: "pc" } }]);
    await settle();
    expect(cloud.writes.length).toBe(writes + 1); // only the other machine's write above
    expect((await s.stores.settings.read()).basePrompt).toBe("local only");
    expect((await snapshot(dataDir))["prompts.json"]).toEqual(local["prompts.json"]); // the cloud's change never arrived

    // No repo is path-missing any more, and no badge counts one.
    expect(s.repos.availabilityOf("other")?.state).toBe("unreachable");
    const views = (await s.api("GET", "/api/repos")).body as { id: string; needsPath: boolean; availability: { state: string } }[];
    expect(views.every((r) => !r.needsPath && r.availability.state !== "path-missing")).toBe(true);
    expect((await s.cloud.status()).pathMissing.count).toBe(0);
    // Every file the sign-out left is as it was (besides the two edits just made).
    const now = await snapshot(dataDir);
    expect(now["repos.json"]).toEqual(local["repos.json"]);
    expect(now["accounts.json"]).toEqual(local["accounts.json"]);
    expect(now["cloud.json"]).toEqual(local["cloud.json"]);
  });
});

describe("downgrades", () => {
  /** One install, signed in against `cloud`. */
  async function machine(cloud: MemoryCloud, platform: NodeJS.Platform) {
    const dataDir = join(await tempDir(), "data");
    const { stores } = await openDataStores({ dataDir, logger: memoryLogger() });
    const adapters = createAdapters();
    for (const id of ["claude-code", "cursor-agent"] as const) {
      Object.assign(adapters[id], { checkAuth: async () => ({ state: "logged-out", email: null, plan: null }) });
    }
    const hub = new WsHub();
    const accounts = new AccountService(stores, adapters, hub);
    const repos = new RepoService(stores);
    const prompts = new PromptLibrary(stores);
    const make = () =>
      new CloudSync({ stores, accounts, repos, prompts, storeFactory: cloud.factory, busyRepoIds: () => new Set(), onStatus: () => {}, env: {}, debounceMs: 5, platform });
    const sync = make();
    syncs.push(sync);
    await sync.init();
    await sync.setConfig(CONFIG);
    return { dataDir, stores, accounts, repos, prompts, sync, make };
  }

  it("a synced data folder still parses, field for field, with the previous release's schemas", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "darwin");
    const repoDir = await makeGitRepo(join(mac.dataDir, ".."), "app");
    const repo = await mac.repos.register(repoDir);
    await mac.accounts.create("work", "claude-code");
    await mac.accounts.create("mac-cursor", "cursor-agent");
    await mac.repos.update(repo.id, { accountChain: ["work"], labels: ["company"] });
    await (await mac.repos.prompts(repo.id)).create("Rules", "RULES", { default: true });
    await mac.prompts.create("Review", "Review it.");
    await mac.sync.signIn({ method: "password", email: EMAIL, password: PASSWORD, create: true });
    await settle();

    const pc = await machine(cloud, "win32");
    await pc.accounts.create("pc-cursor", "cursor-agent"); // so the Mac's Cursor account arrives blocked
    await pc.sync.signIn({ method: "password", email: EMAIL, password: PASSWORD, create: false });
    await pc.sync.choose("merge").catch(() => undefined);
    await settle();
    // The PC really is in the synced state: a repo without its path here, a blocked Cursor account.
    expect((await pc.repos.get(repo.id)).needsPath).toBe(true);
    expect((await pc.accounts.listRaw()).find((a) => a.id === "mac-cursor")?.blocked).toContain("Only one Cursor account");

    for (const m of [mac, pc]) {
      const files: [string, { parse(v: unknown): unknown }][] = [
        ["settings.json", OldSettingsFile],
        ["accounts.json", OldAccountsFile],
        ["repos.json", OldReposFile],
        ["prompts.json", OldPromptsFile],
        [join("knowledge", `${repo.id}.json`), OldKnowledgeFile],
      ];
      for (const [name, schema] of files) {
        const raw = await json(join(m.dataDir, name));
        // The old build reads it, and writing it back would keep every field: nothing sync needs is lost.
        expect(schema.parse(raw), name).toEqual(raw);
      }
    }
  });

  it("edits an older build made while sync was off win on the next sync", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "darwin");
    const repoDir = await makeGitRepo(join(mac.dataDir, ".."), "app");
    const repo = await mac.repos.register(repoDir);
    await mac.sync.signIn({ method: "password", email: EMAIL, password: PASSWORD, create: true });
    await settle();
    await mac.sync.shutdown();

    // The older build (no sync) rewrites repos.json with its own schema, a newer edit than the cloud's.
    const file = join(mac.dataDir, "repos.json");
    const old = OldReposFile.parse(await json(file));
    old.repos[0]!.labels = ["edited-in-old-build"];
    await writeFile(file, `${JSON.stringify({ schemaVersion: 1, ...old }, null, 2)}\n`);
    // Meanwhile, nothing else changed it in the cloud. The new build starts again with the saved login.
    const again = mac.make();
    syncs.push(again);
    await again.init();
    await settle();
    expect((await again.status()).state).toBe("synced");
    expect(cloud.all()[`repos/${repo.id}`]).toMatchObject({ labels: ["edited-in-old-build"] });
    expect((await mac.repos.get(repo.id)).labels).toEqual(["edited-in-old-build"]);
  });
});

describe("broken config or Firebase down", () => {
  async function runsATask(factory: CloudStoreFactory) {
    const claude = fakeCli("fake-claude");
    await chmod(claude, 0o755);
    const dir = await tempDir();
    process.env.FAKE_PROMPT_LOG = join(dir, "received.ndjson");
    const dataDir = join(dir, "data");
    const s = await track(server(dataDir, { factory, realLogins: true }));
    await s.stores.settings.update((st) => {
      st.providers["claude-code"].binary = claude;
    });
    // Signed in earlier: a config and a saved login.
    await s.stores.cloud.update((c) => {
      c.firebase = CONFIG;
    });
    await s.stores.cloudSession.update((c) => {
      c.entries = { user: { uid: "u" } };
    });
    await s.accounts.create("work", "claude-code");
    const repo = await s.repos.register(await makeGitRepo(dir, "app"));
    await s.repos.update(repo.id, { accountChain: ["work"] });
    s.cloud.setWindowActive(true);
    void s.cloud.init(); // never awaited by the server either
    await s.queue.init();
    const task = await s.queue.create({ repo: repo.id, message: "do it" });
    const done = await waitFor(async () => (await s.queue.list()).find((t) => t.id === task.id && t.status === "needs-review"));
    expect(done.status).toBe("needs-review");
    return s;
  }

  it("a bad config: the queue still runs a task end to end; the error shows only in the cloud status, retried with backoff", async () => {
    let calls = 0;
    const s = await runsATask(async () => {
      calls++;
      throw new Error("The Firebase API key isn't valid.");
    });
    const status = await s.cloud.status();
    expect(status.state).toBe("error");
    expect(status.error).toContain("API key");
    await waitFor(async () => calls >= 2); // retried while the window is active
    // Not while no window is the active one.
    s.cloud.setWindowActive(false);
    await settle();
    const seen = calls;
    await new Promise((r) => setTimeout(r, 400));
    expect(calls).toBeLessThanOrEqual(seen + 1);
    // Signing out stops it for good.
    s.cloud.setWindowActive(true);
    await s.cloud.signOut();
    const after = calls;
    await new Promise((r) => setTimeout(r, 300));
    expect(calls).toBe(after);
    expect((await s.cloud.status()).state).toBe("signed-out");
  });

  it("Firebase unreachable (the saved login never restores): the queue still runs a task end to end", async () => {
    const hanging = (_c: FirebaseConfig, _s: SessionStorage): CloudStore => ({
      restore: () => new Promise(() => {}),
      signIn: () => new Promise(() => {}),
      signOut: async () => {},
      write: () => new Promise(() => {}),
      listen: () => ({ ready: new Promise(() => {}), stop: () => {} }),
      claimLease: () => new Promise(() => {}),
      readLease: () => new Promise(() => {}),
      setLeaseRunning: () => new Promise(() => {}),
      reconnect: async () => {},
      close: async () => {},
    });
    const s = await runsATask(hanging);
    expect((await s.cloud.status()).state).toBe("connecting");
    await s.cloud.signOut();
    expect((await s.cloud.status()).state).toBe("signed-out");
  });
});
