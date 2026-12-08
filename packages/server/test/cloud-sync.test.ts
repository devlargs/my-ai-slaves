import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createAdapters } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import { CloudSync } from "../src/services/cloud/cloud-sync";
import { knownPart, localDocs, mergeDeep, repoPathFor, viewFor } from "../src/services/cloud/docs";
import { nullBroadcaster } from "../src/services/common";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { QueueService } from "../src/services/queue-service";
import { RepoGit } from "../src/services/repo-git";
import { localPathProblem, RepoService } from "../src/services/repo-service";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { MemoryCloud, type MemoryCloudStore } from "./fixtures/memory-cloud";
import { memoryLogger, tempDir } from "./helpers";

// SSH repos are checked in the background: never with the real ssh here ("down-host" fails at once).
process.env.SLAVES_SSH_BIN = join(resolve(fileURLToPath(new URL("./fixtures", import.meta.url))), "fake-ssh.mjs");

const CONFIG = { apiKey: "test-key", authDomain: "test.firebaseapp.com", projectId: "test", appId: "1:2:web:3" };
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

/** Lets debounced uploads and listener deliveries land. */
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 25));
};

/** One install of the app (its own data folder), signed in against the shared in-memory cloud. */
async function machine(cloud: MemoryCloud, kind: "mac" | "pc", opts: { dir?: string; repoPlatform?: NodeJS.Platform; writeTimeoutMs?: number } = {}) {
  const dir = opts.dir ?? (await tempDir());
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger(), platform: kind === "mac" ? "darwin" : "win32" });
  const adapters = createAdapters();
  // No CLI is ever asked: every login check here says "logged out".
  for (const id of ["claude-code", "cursor-agent"] as const) {
    Object.assign(adapters[id], { checkAuth: async () => ({ state: "logged-out", email: null, plan: null }) });
  }
  const accounts = new AccountService(stores, adapters, nullBroadcaster);
  const repos = new RepoService(stores, undefined, opts.repoPlatform);
  const prompts = new PromptLibrary(stores);
  const busy = new Set<string>();
  let clock = new Date("2026-11-30T10:00:00Z");
  const queue = new QueueService({
    stores,
    accounts,
    repos,
    git: new RepoGit(),
    assembler: new PromptAssembler({ globalBasePrompt: async () => (await stores.settings.read()).basePrompt }),
    adapters,
    broadcaster: nullBroadcaster,
    attachments: new AttachmentStore(stores.paths.attachmentsDir),
    prompts,
  });
  let store: MemoryCloudStore | null = null;
  const sync = new CloudSync({
    stores,
    accounts,
    repos,
    prompts,
    storeFactory: (config, session) => {
      store = cloud.factory(config, session);
      return store;
    },
    busyRepoIds: () => busy,
    onStatus: () => {},
    platform: kind === "mac" ? "darwin" : "win32",
    now: () => clock,
    debounceMs: 5,
    writeTimeoutMs: opts.writeTimeoutMs,
    shutdownWaitMs: 200,
    env: {},
  });
  queue.onRunEnded(() => sync.runEnded());
  await sync.init();
  // A data folder opened again already has the config (and maybe a saved login).
  if (!opts.dir) await sync.setConfig(CONFIG);
  const machineId = (await stores.cloud.read()).machineId as string;
  return {
    dir,
    stores,
    accounts,
    repos,
    prompts,
    queue,
    sync,
    busy,
    machineId,
    store: () => store as unknown as MemoryCloudStore,
    at: (iso: string) => {
      clock = new Date(iso);
    },
    signIn: (create = false) => sync.signIn({ method: "password", email: EMAIL, password: PASSWORD, create }),
  };
}

describe("cloud sync", () => {
  it("syncs account metadata but never a login: the other machine shows it logged out", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.accounts.create("work", "claude-code");
    // The CLI's login on the Mac: a token file in its config folder.
    await writeFile(join(mac.stores.paths.cliConfigDir, "work", ".credentials.json"), '{"token":"SECRET-TOKEN"}');
    await mac.stores.accounts.update((f) => {
      f.accounts[0]!.status = "available";
      f.accounts[0]!.limitedUntil = "2026-11-30T12:00:00+08:00";
      f.accounts[0]!.lastLimitReason = "limit reached";
    });
    const status = await mac.signIn(true);
    expect(["synced", "syncing"]).toContain(status.state);

    const uploaded = JSON.stringify(cloud.writes);
    expect(uploaded).not.toContain("SECRET-TOKEN");
    expect(uploaded).not.toContain("cli-config");
    expect(uploaded).not.toContain("configDir");
    expect(uploaded).not.toContain("limitedUntil");
    expect(uploaded).not.toContain("limit reached");
    expect(uploaded).not.toContain(PASSWORD);
    expect(cloud.all()["accounts/work"]).toMatchObject({ id: "work", label: "work", provider: "claude-code", host: null, hidden: false });
    expect(cloud.all()["accounts/work"]).not.toHaveProperty("status");

    const pc = await machine(cloud, "pc");
    // A blank machine just takes the cloud's copy, no question asked (a follow-up upload may still run).
    expect(["synced", "syncing"]).toContain((await pc.signIn()).state);
    const [account] = await pc.accounts.listRaw();
    expect(account).toMatchObject({ id: "work", status: "logged-out", limitedUntil: null, lastLimitReason: null });
    // Its config folder is built here the way AccountService does, empty: the login stayed on the Mac.
    expect(account?.configDir).toBe(join("cli-config", "work"));
    expect(await readdir(join(pc.stores.paths.cliConfigDir, "work"))).toEqual([]);
    // The session file holds Firebase's login (a refresh token), never the password.
    expect(JSON.stringify(await pc.stores.cloudSession.read())).not.toContain(PASSWORD);
  });

  it("keeps a second Cursor account on a machine blocked and logged out", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.accounts.create("mac-cursor", "cursor-agent");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc");
    await pc.accounts.create("pc-cursor", "cursor-agent");
    await pc.signIn();
    await pc.sync.choose("merge");
    const pulled = (await pc.accounts.listRaw()).find((a) => a.id === "mac-cursor");
    expect(pulled?.status).toBe("logged-out");
    expect(pulled?.blocked).toContain("Only one Cursor account");
    expect((await pc.accounts.listRaw()).find((a) => a.id === "pc-cursor")?.blocked).toBeNull();
  });

  it("a Mac's data folder opened on a PC is a new machine: its repos need their path set on the PC", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac", { repoPlatform: "darwin" });
    // A Mac path as repos.json keeps it (the folder doesn't have to exist for this).
    await mac.stores.repos.update((f) => {
      f.repos.push({
        id: "my-app",
        name: "my-app",
        host: null,
        path: "/Users/me/code/my-app",
        defaultBranch: "main",
        accountChain: [],
        committerId: null,
        committerName: null,
        committerEmail: null,
        labels: [],
        hidden: false,
        githubIssues: {} as never,
        createdAt: "2026-11-30T10:00:00+08:00",
        updatedAt: "2026-11-30T10:00:00+08:00",
      } as never);
    });
    await mac.signIn(true);
    await settle();
    expect(cloud.all()["repos/my-app"]?.paths).toEqual({ [mac.machineId]: "/Users/me/code/my-app" });
    await mac.sync.shutdown();

    // The same folder (a synced drive) opened on a PC: the PC keeps its own cloud.json and login
    // (.data/windows/), so it signs in itself and is a new machine in the cloud.
    const pc = await machine(cloud, "pc", { dir: mac.dir, repoPlatform: "win32" });
    await settle();
    expect((await pc.sync.status()).state).toBe("signed-out");
    await pc.sync.setConfig(CONFIG);
    await pc.signIn();
    await settle();
    const cloudFile = await pc.stores.cloud.read();
    expect(cloudFile.machineName).toBe("PC");
    expect(cloudFile.machineId).not.toBe(mac.machineId);
    const repo = await pc.repos.get("my-app");
    expect(repo.needsPath).toBe(true);
    expect((await pc.repos.checkAvailability(repo)).state).toBe("path-missing");
    // The Mac's path stays the Mac's: nothing was written under the PC's id.
    expect(cloud.all()["repos/my-app"]?.paths).toEqual({ [mac.machineId]: "/Users/me/code/my-app" });
  });

  it("merges repo paths per machine; a repo without a path here is path-missing and its tasks wait", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const macPath = await makeGitRepo(mac.dir, "app");
    const repo = await mac.repos.register(macPath);
    await mac.accounts.create("work", "claude-code");
    await mac.repos.update(repo.id, { accountChain: ["work"], labels: ["company"] });
    await mac.signIn(true);
    expect(cloud.all()[`repos/${repo.id}`]).toMatchObject({ paths: { [mac.machineId]: macPath }, labels: ["company"] });

    const pc = await machine(cloud, "pc");
    await pc.signIn();
    await pc.queue.init();
    const [pulled] = await pc.repos.list();
    expect(pulled).toMatchObject({ id: repo.id, needsPath: true, accountChain: ["work"], labels: ["company"] });
    expect((await pc.repos.checkAvailability(pulled!)).state).toBe("path-missing");
    expect((await pc.sync.status()).pathMissing).toEqual({ count: 1, firstRepoId: repo.id });

    const task = await pc.queue.create({ repo: repo.id, message: "do it" });
    let waiting = (await pc.queue.list()).find((t) => t.id === task.id);
    for (let i = 0; i < 100 && !waiting?.waitingNote; i++) {
      await new Promise((r) => setTimeout(r, 20));
      waiting = (await pc.queue.list()).find((t) => t.id === task.id);
    }
    expect(waiting?.status).toBe("pending");
    expect(waiting?.waitingNote).toContain("path on this");

    // A folder that isn't a git repo is refused; the repo stays path-missing.
    const notGit = join(pc.dir, "plain");
    await mkdir(notGit);
    await expect(pc.repos.setPath(repo.id, notGit)).rejects.toThrow("Not a git repository");
    expect((await pc.repos.get(repo.id)).needsPath).toBe(true);

    const pcPath = await makeGitRepo(pc.dir, "app-on-pc");
    await pc.repos.setPath(repo.id, pcPath);
    expect(pc.repos.availabilityOf(repo.id)?.state).toBe("ok");
    expect((await pc.sync.status()).pathMissing.count).toBe(0);
    await settle();

    // Each machine's path under its own key; neither overwrote the other.
    expect(cloud.all()[`repos/${repo.id}`]?.paths).toEqual({ [mac.machineId]: macPath, [pc.machineId]: pcPath });
    expect((await mac.repos.get(repo.id)).path).toBe(macPath);
    expect((await pc.repos.get(repo.id)).path).toBe(pcPath);
  });

  it("a change made on a machine without the repo's path keeps the other machines' paths in the cloud", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const macPath = await makeGitRepo(mac.dir, "app");
    const repo = await mac.repos.register(macPath);
    await mac.signIn(true);

    const pc = await machine(cloud, "pc");
    await pc.signIn();
    expect((await pc.repos.get(repo.id)).needsPath).toBe(true);

    await pc.repos.update(repo.id, { labels: ["edited-on-pc"] });
    await settle();
    const stored = cloud.all()[`repos/${repo.id}`];
    expect(stored).toMatchObject({ labels: ["edited-on-pc"], paths: { [mac.machineId]: macPath } });
    expect((await mac.repos.get(repo.id))).toMatchObject({ path: macPath, labels: ["edited-on-pc"] });
    expect((await pc.repos.get(repo.id)).needsPath).toBe(true);
  });

  it("stores an SSH repo's path once, the same for every machine", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.stores.repos.update((f) => {
      f.repos.push({
        id: "server-app",
        name: "server-app",
        host: "down-devbox",
        path: "/home/me/server-app",
        needsPath: false,
        defaultBranch: "main",
        accountChain: [],
        committerId: null,
        committerName: null,
        committerEmail: null,
        labels: [],
        hidden: false,
        githubIssues: { mode: "off", label: null, template: "t", closeOnFinish: false, since: null },
        createdAt: "2026-11-30T10:00:00+08:00",
        updatedAt: "2026-11-30T10:00:00+08:00",
      });
    });
    await mac.signIn(true);
    const doc = cloud.all()["repos/server-app"];
    expect(doc).toMatchObject({ host: "down-devbox", path: "/home/me/server-app" });
    expect(doc).not.toHaveProperty("paths");
    const pc = await machine(cloud, "pc");
    await pc.signIn();
    expect(await pc.repos.get("server-app")).toMatchObject({ host: "down-devbox", path: "/home/me/server-app", needsPath: false });
  });

  it("a cloud field this build doesn't write causes no uploads (no endless write loop)", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.signIn(true);
    await settle();
    const [uid] = [...cloud.docs.keys()];
    // A newer release on another machine adds a setting, at every level this build reads.
    cloud.write(uid as string, [
      {
        path: "settings/general",
        data: {
          someNewSetting: true,
          providers: { "claude-code": { newOption: 1 }, "future-cli": { model: "x" } },
          updatedAt: "2026-11-30T11:00:00+08:00",
          updatedBy: "other",
        },
      },
    ]);
    await settle();
    const mine = () => cloud.writes.filter((w) => w.data.updatedBy === mac.machineId).length;
    const before = mine();
    await settle();
    expect(mine()).toBe(before);
    // An edit here goes up once, and the merged document (still with the new field) then matches.
    await mac.stores.settings.update((f) => {
      f.basePrompt = "Be brief.";
    });
    await settle();
    await settle();
    await settle();
    expect(mine()).toBe(before + 1);
    expect(cloud.all()["settings/general"]).toMatchObject({ someNewSetting: true, basePrompt: "Be brief." });
    expect((await mac.sync.status()).state).toBe("synced");
  });

  it("re-adding a removed repo from an SSH host (and back) settles after one write", async () => {
    const cloud = new MemoryCloud();
    // Literal Mac paths (no real folder), so this machine checks paths as a Mac on every runner (Windows too).
    const mac = await machine(cloud, "mac", { repoPlatform: "darwin" });
    const repo = (host: string | null, path: string) => ({
      id: "app",
      name: "app",
      host,
      path,
      needsPath: false,
      defaultBranch: "main",
      accountChain: [],
      committerId: null,
      committerName: null,
      committerEmail: null,
      labels: [],
      hidden: false,
      githubIssues: { mode: "off" as const, label: null, template: "t", closeOnFinish: false, since: null },
      createdAt: "2026-11-30T10:00:00+08:00",
      updatedAt: "2026-11-30T10:00:00+08:00",
    });
    await mac.stores.repos.update((f) => {
      f.repos.push(repo(null, "/Users/me/code/app"));
    });
    await mac.signIn(true);
    await settle();
    const writesTo = () => cloud.writes.filter((w) => w.path === "repos/app").length;
    for (const [host, path] of [
      ["down-devbox", "/home/me/app"],
      [null, "/Users/me/code/app"],
    ] as const) {
      await mac.repos.remove("app");
      await settle();
      const before = writesTo();
      await mac.stores.repos.update((f) => {
        f.repos.push(repo(host, path));
      });
      await settle();
      await settle();
      expect(writesTo()).toBe(before + 1);
    }
    // The cloud doc keeps both fields (merge), and this machine still reads the right path.
    expect(cloud.all()["repos/app"]).toMatchObject({ host: null, path: "/home/me/app", paths: { [mac.machineId]: "/Users/me/code/app" } });
    expect((await mac.sync.status()).state).toBe("synced");
  });

  it("a repo deleted elsewhere keeps its prompts here while tasks for it are queued", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const repo = await mac.repos.register(await makeGitRepo(mac.dir, "app"));
    await mac.accounts.create("work", "claude-code");
    await mac.repos.update(repo.id, { accountChain: ["work"] });
    const rule = await (await mac.repos.prompts(repo.id)).create("how-to-commit", "COMMIT RULES", { default: true });
    await mac.signIn(true);

    const pc = await machine(cloud, "pc");
    await pc.signIn();
    await pc.queue.init();
    expect((await (await pc.repos.prompts(repo.id)).list()).map((p) => p.name)).toEqual(["how-to-commit"]);
    const task = await pc.queue.create({ repo: repo.id, message: "do it" });

    await mac.repos.remove(repo.id);
    await settle();
    await settle();
    expect(cloud.all()[`repos/${repo.id}`]).toMatchObject({ deleted: true });
    expect(cloud.all()[`repoPrompts/${repo.id}`]).toMatchObject({ deleted: true });
    // Kept here (a task is queued), and so are its prompts: the waiting task still sends them.
    expect((await pc.repos.list()).map((r) => r.id)).toEqual([repo.id]);
    const kept = await (await pc.repos.prompts(repo.id)).resolve([rule.id]);
    expect(kept.prompts.map((p) => p.body)).toEqual(["COMMIT RULES"]);
    expect(kept.missing).toEqual([]);

    // Once the repo can go, its prompts go with it.
    await pc.queue.discard(task.id);
    pc.sync.runEnded();
    await settle();
    await settle();
    expect(await pc.repos.list()).toEqual([]);
    expect(existsSync(join(pc.stores.paths.knowledgeDir, `${repo.id}.json`))).toBe(false);
    expect((await pc.sync.status()).state).toBe("synced");
  });

  it("keeps hidden repos and subscriptions hidden after a pull, out of every response", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const secret = await mac.repos.register(await makeGitRepo(mac.dir, "secret-project"));
    await mac.accounts.create("secret-claude", "claude-code");
    await mac.repos.setHidden(secret.id, true);
    await mac.accounts.setHidden("secret-claude", true);
    await mac.signIn(true);

    const pc = await machine(cloud, "pc");
    await pc.signIn();
    expect((await pc.repos.get(secret.id)).hidden).toBe(true);
    expect((await pc.accounts.get("secret-claude")).hidden).toBe(true);
    expect(await pc.repos.listViews()).toEqual([]);
    expect(await pc.accounts.list()).toEqual([]);
    // Path-missing, but hidden: not counted or named in the status the page gets.
    const status = await pc.sync.status();
    expect(status.pathMissing).toEqual({ count: 0, firstRepoId: null });
    expect(JSON.stringify(status)).not.toContain("secret");
  });

  it("syncs the kinds of computer a repo is hidden on, and showing it again there", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const repo = await mac.repos.register(await makeGitRepo(mac.dir, "mac-only"));
    await mac.repos.setHidden(repo.id, true, "windows");
    await mac.signIn(true);
    await settle();
    expect(cloud.all()[`repos/${repo.id}`]).toMatchObject({ hidden: false, hiddenOn: ["windows"] });

    const pc = await machine(cloud, "pc");
    await pc.signIn();
    expect(await pc.repos.get(repo.id)).toMatchObject({ hidden: false, hiddenOn: ["windows"] });

    await mac.repos.setHidden(repo.id, false, "windows");
    await settle();
    await settle();
    expect(cloud.all()[`repos/${repo.id}`]).toMatchObject({ hiddenOn: [] });
    expect((await pc.repos.get(repo.id)).hiddenOn).toBeUndefined();
  });

  it("never uploads the queue, history, activity, Desktop app settings or local-only state", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const repo = await mac.repos.register(await makeGitRepo(mac.dir, "app"));
    await mac.accounts.create("work", "claude-code");
    await mac.repos.update(repo.id, { accountChain: ["work"] });
    await mac.queue.init();
    await mac.queue.create({ repo: repo.id, message: "QUEUED-TASK-MESSAGE" });
    await mac.stores.activity.append({ taskId: "t", repo: repo.id, account: null, event: "warning", detail: "ACTIVITY-LINE" });
    await mac.stores.githubIssues.update((f) => {
      f.repos[repo.id] = { imported: [4242], etag: "ETAG-VALUE", slug: null, query: null };
    });
    await mac.repos.update(repo.id, { githubIssues: { mode: "any" } });
    await mac.signIn(true);
    await mac.prompts.create("Library prompt", "body");
    await settle();

    const collections = new Set(Object.keys(cloud.all()).map((p) => p.split("/")[0]));
    expect([...collections].sort()).toEqual(["accounts", "labels", "machines", "presence", "prompts", "repoPrompts", "repos", "settings"]);
    // The lease (one active machine) has a `since` of its own: only these fields.
    expect(Object.keys(cloud.all()["presence/active"] ?? {}).sort()).toEqual(["machineId", "machineName", "platform", "runningTasks", "since", "updatedAt"]);
    const uploaded = JSON.stringify(cloud.writes.filter((w) => w.path !== "presence/active"));
    for (const local of ["QUEUED-TASK-MESSAGE", "ACTIVITY-LINE", "ETAG-VALUE", "4242", "since", "desktop", "cloud-session"]) {
      expect(uploaded).not.toContain(local);
    }
    expect(cloud.all()[`repos/${repo.id}`]?.githubIssues).toEqual(
      expect.objectContaining({ mode: "any", closeOnFinish: false }),
    );
  });

  it("last write wins per document, and different documents both survive", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc");
    await pc.signIn();
    const save = async (m: Awaited<ReturnType<typeof machine>>, patch: (s: Awaited<ReturnType<typeof m.stores.settings.read>>) => void) => {
      const current = await m.stores.settings.read();
      patch(current);
      await m.stores.settings.update(() => current);
    };

    // The PC (the active one: it signed in last) edits while offline (10:00); meanwhile the Mac takes
    // over, edits later (10:05) and uploads.
    pc.store().goOffline();
    pc.at("2026-11-30T10:00:00Z");
    await save(pc, (s) => {
      s.basePrompt = "from the PC";
      s.committers = [{ id: "c1", name: "PC Person", email: "pc@example.com", label: null }];
    });
    await settle();
    await mac.sync.takeOver();
    mac.at("2026-11-30T10:05:00Z");
    await save(mac, (s) => {
      s.basePrompt = "from the Mac";
    });
    await settle();
    expect(cloud.all()["settings/general"]?.basePrompt).toBe("from the Mac");

    // Back online: the Mac's newer base prompt wins on the PC, the PC's committers (only it changed) go up.
    pc.store().goOnline();
    await pc.sync.syncNow();
    await settle();
    expect((await pc.stores.settings.read()).basePrompt).toBe("from the Mac");
    expect(cloud.all()["settings/committers"]?.committers).toEqual([expect.objectContaining({ id: "c1" })]);
    expect((await mac.stores.settings.read()).committers.map((c) => c.id)).toEqual(["c1"]);

    // The other way round: a newer edit on the PC (10:10, after taking over) beats an older one
    // waiting on the Mac (10:06, made offline while it was the active one).
    mac.store().goOffline();
    mac.at("2026-11-30T10:06:00Z");
    await save(mac, (s) => {
      s.maxParallelTasks = 3;
    });
    await settle();
    await pc.sync.takeOver();
    pc.at("2026-11-30T10:10:00Z");
    await save(pc, (s) => {
      s.maxParallelTasks = 5;
    });
    await settle();
    mac.store().goOnline();
    await mac.sync.syncNow();
    await settle();
    expect((await mac.stores.settings.read()).maxParallelTasks).toBe(5);
    expect(cloud.all()["settings/general"]?.maxParallelTasks).toBe(5);
  });

  it("never sends an edit made offline: back online, the newer cloud edit wins and nothing hangs", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc");
    await pc.signIn();
    await settle();
    const save = async (m: Awaited<ReturnType<typeof machine>>, basePrompt: string) => {
      const current = await m.stores.settings.read();
      await m.stores.settings.update(() => ({ ...current, basePrompt }));
    };

    // The PC edits offline (10:00): nothing is handed to the store (Firestore would queue it).
    pc.store().goOffline();
    pc.at("2026-11-30T10:00:00Z");
    await save(pc, "from the PC (offline)");
    await settle();
    expect(pc.store().queued).toHaveLength(0);
    expect((await pc.stores.cloud.read()).dirty["settings/general"]).toBeTruthy();
    expect((await pc.sync.status()).state).toBe("offline");

    // The Mac takes over and edits later (10:05).
    await mac.sync.takeOver();
    mac.at("2026-11-30T10:05:00Z");
    await save(mac, "from the Mac (newer)");
    await settle();

    // Back online, no Sync now clicked: the sync it runs by itself keeps the newer edit everywhere.
    pc.store().goOnline();
    // The PC's own sync runs in the background; on a slow runner it can take longer than settle().
    await vi.waitFor(
      async () => {
        expect(cloud.all()["settings/general"]?.basePrompt).toBe("from the Mac (newer)");
        expect((await pc.stores.settings.read()).basePrompt).toBe("from the Mac (newer)");
        expect((await mac.stores.settings.read()).basePrompt).toBe("from the Mac (newer)");
      },
      { timeout: 5000, interval: 25 },
    );
    expect(JSON.stringify(cloud.writes)).not.toContain("from the PC (offline)");

    // An edit made offline, then Sign out and quit: both finish at once, and nothing is sent.
    pc.store().goOffline();
    await save(pc, "offline again");
    await settle();
    const t0 = Date.now();
    expect((await pc.sync.signOut()).state).toBe("signed-out");
    await pc.sync.shutdown();
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(JSON.stringify(cloud.writes)).not.toContain("offline again");
  });

  it("gives up on an upload that never settles (offline not noticed yet) and drops it", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc", { writeTimeoutMs: 100 });
    await pc.signIn();
    await settle();
    const stuck = pc.store();

    // The connection drops without the listener saying so: the write is queued and stays pending.
    stuck.dropSilently();
    pc.at("2026-11-30T10:00:00Z");
    const current = await pc.stores.settings.read();
    await pc.stores.settings.update(() => ({ ...current, basePrompt: "stuck on the PC" }));
    await settle();
    // Timed out: the store is closed, which drops the queued write, and the error shows.
    expect((await pc.sync.status()).state).toBe("error");
    expect(stuck.queued).toHaveLength(0);
    expect((await pc.stores.cloud.read()).dirty["settings/general"]).toBeTruthy();

    // Whatever happens to that connection later, the dropped write is never sent.
    stuck.goOnline();
    await settle();
    expect(JSON.stringify(cloud.writes)).not.toContain("stuck on the PC");

    const t0 = Date.now();
    await pc.sync.signOut();
    await pc.sync.shutdown();
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it("asks once on the first sign-in when both sides have data, and backs up first", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.prompts.create("Mac prompt", "from the mac");
    await mac.stores.settings.update((s) => {
      s.basePrompt = "MAC BASE";
    });
    await mac.signIn(true);

    // "Use cloud settings": the cloud's copy wins; what only this machine has is kept and uploaded.
    const pc = await machine(cloud, "pc");
    await pc.prompts.create("PC prompt", "from the pc");
    await pc.stores.settings.update((s) => {
      s.basePrompt = "PC BASE";
    });
    expect((await pc.signIn()).state).toBe("needs-choice");
    expect((await pc.stores.settings.read()).basePrompt).toBe("PC BASE"); // nothing changes before the answer
    await pc.sync.choose("cloud");
    expect((await pc.stores.settings.read()).basePrompt).toBe("MAC BASE");
    const backups = (await readdir(pc.stores.paths.root)).filter((f) => f.includes(".before-sync-"));
    expect(backups.some((f) => f.startsWith("settings.json.before-sync-"))).toBe(true);
    expect(backups.some((f) => f.startsWith("prompts.json.before-sync-"))).toBe(true);
    expect(pc.stores.recoveries.filter((r) => r.outcome === "backup").length).toBeGreaterThan(0);
    // Signing in again later doesn't ask again.
    await pc.sync.signOut();
    expect(["synced", "syncing"]).toContain((await pc.signIn()).state);

    // "Upload this PC's settings": this machine's copy replaces the cloud's.
    const cloud2 = new MemoryCloud();
    const mac2 = await machine(cloud2, "mac");
    await mac2.prompts.create("Mac only", "x");
    await mac2.stores.settings.update((s) => {
      s.basePrompt = "MAC BASE";
    });
    await mac2.signIn(true);
    const pc2 = await machine(cloud2, "pc");
    await pc2.stores.settings.update((s) => {
      s.basePrompt = "PC BASE";
    });
    await pc2.signIn();
    await pc2.sync.choose("upload");
    await settle();
    expect(cloud2.all()["settings/general"]?.basePrompt).toBe("PC BASE");
    expect((await mac2.stores.settings.read()).basePrompt).toBe("PC BASE");

    // "Merge": newest wins per item.
    const cloud3 = new MemoryCloud();
    const mac3 = await machine(cloud3, "mac");
    mac3.at("2020-01-01T00:00:00Z"); // its upload is older than the PC's prompt
    await mac3.stores.repos.update((f) => {
      f.labelColors = { company: "blue" };
    });
    await mac3.signIn(true);
    const pc3 = await machine(cloud3, "pc");
    await pc3.prompts.create("PC prompt", "pc");
    await pc3.signIn();
    await pc3.sync.choose("merge");
    await settle();
    expect((await pc3.stores.repos.read()).labelColors).toEqual({ company: "blue" });
    expect((await mac3.prompts.list()).map((p) => p.name)).toEqual(["PC prompt"]);
  });

  it("syncs label colours both ways, a label set back to gray too", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.repos.setLabelColor("Company", "blue");
    await mac.repos.setLabelColor("client", "green");
    await mac.signIn(true);
    const pc = await machine(cloud, "pc");
    await pc.signIn();
    await settle();
    expect((await pc.stores.repos.read()).labelColors).toEqual({ company: "blue", client: "green" });

    // Back to gray on the PC: the key is gone from the cloud too, not merged back in.
    await pc.repos.setLabelColor("company", "gray");
    await pc.repos.setLabelColor("client", "pink");
    await settle();
    expect(cloud.all()["labels/colors"]?.colors).toEqual({ client: "pink" });
    expect((await mac.stores.repos.read()).labelColors).toEqual({ client: "pink" });
    expect((await pc.stores.repos.read()).labelColors).toEqual({ client: "pink" });
  });

  it("waits with a pulled change that would break a running task until the run ends", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const macPath = await makeGitRepo(mac.dir, "app");
    const repo = await mac.repos.register(macPath);
    await mac.signIn(true);
    const pc = await machine(cloud, "pc");
    await pc.signIn();
    await pc.repos.setPath(repo.id, await makeGitRepo(pc.dir, "app"));
    await settle();

    pc.busy.add(repo.id); // a task runs there on the PC
    await mac.sync.takeOver(); // the PC's task goes on to the end
    await mac.repos.update(repo.id, { name: "Renamed" });
    await settle();
    expect((await pc.repos.get(repo.id)).name).toBe("app");
    pc.busy.delete(repo.id);
    pc.sync.runEnded();
    await settle();
    expect((await pc.repos.get(repo.id)).name).toBe("Renamed");
  });

  it("a prompt's screenshot isn't uploaded, only its reference", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    const files = new AttachmentStore(mac.stores.paths.attachmentsDir);
    const shot = await files.save(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), "shot.png", "image/png");
    await mac.prompts.create("With screenshot", "look", { attachments: [shot] });
    await mac.signIn(true);
    expect(JSON.stringify(cloud.writes)).not.toContain("UE5H"); // no file bytes, base64 or otherwise
    const pc = await machine(cloud, "pc");
    await pc.signIn();
    const [prompt] = await pc.prompts.list();
    expect(prompt?.attachments.map((a) => a.id)).toEqual([shot.id]);
    expect(await new AttachmentStore(pc.stores.paths.attachmentsDir).missing(prompt?.attachments ?? [])).toEqual([shot.id]);
    expect(await files.missing([shot])).toEqual([]);
  });

  it("wrong passwords are refused and nothing is saved", async () => {
    const cloud = new MemoryCloud();
    const mac = await machine(cloud, "mac");
    await mac.signIn(true);
    await mac.sync.signOut();
    await expect(mac.sync.signIn({ method: "password", email: EMAIL, password: "wrong one", create: false })).rejects.toThrow(
      "Wrong email or password",
    );
    expect((await mac.sync.status()).state).toBe("signed-out");
    expect((await mac.stores.cloudSession.read()).entries).toEqual({});
    expect(existsSync(mac.stores.paths.cloudSession)).toBe(false);
  });
});

describe("cloud docs (pure)", () => {
  it("handles Windows and Mac paths with node:path rules on any OS", () => {
    expect(localPathProblem("C:\\Users\\me\\dev\\x", "win32")).toBeNull();
    expect(localPathProblem("\\\\server\\share\\x", "win32")).toBeNull();
    expect(localPathProblem("/Users/me/dev/x", "win32")).toContain("Not a path on this PC");
    expect(localPathProblem("C:\\Users\\me\\dev\\x", "darwin")).toContain("Not a path on this Mac");
    expect(localPathProblem("/Users/me/dev/x", "darwin")).toBeNull();
    expect(localPathProblem("relative/x", "linux")).toContain("Not a path");

    const doc = { host: null, paths: { mac: "/Users/me/dev/x", pc: "C:\\Users\\me\\dev\\x" } };
    expect(repoPathFor(doc, "pc")).toBe("C:\\Users\\me\\dev\\x");
    expect(repoPathFor(doc, "mac")).toBe("/Users/me/dev/x");
    expect(repoPathFor(doc, "linux-box")).toBeNull();
    expect(viewFor("repos/x", { ...doc, updatedAt: "t", updatedBy: "mac" }, "pc")).toEqual({ host: null, paths: { pc: "C:\\Users\\me\\dev\\x" } });
  });

  it("merges nested maps like Firestore's merge, so another machine's path is never overwritten", () => {
    const stored = { name: "x", paths: { mac: "/Users/me/x" }, labels: ["a", "b"] };
    expect(mergeDeep(stored, { name: "y", paths: { pc: "C:\\x" }, labels: ["c"] })).toEqual({
      name: "y",
      paths: { mac: "/Users/me/x", pc: "C:\\x" },
      labels: ["c"],
    });
  });

  it("replaces a field with an empty map, as Firestore's merge does", () => {
    expect(mergeDeep({ paths: { mac: "/Users/me/x" }, name: "x" }, { paths: {} })).toEqual({ paths: {}, name: "x" });
  });

  it("keeps each machine's CLI command apart", () => {
    const settings = {
      basePrompt: "",
      maxParallelTasks: 2,
      limitCooldownMinutes: 60,
      committers: [],
      defaultCommitterId: null,
      commitAvatars: false,
      githubIssuePolling: false,
      githubIssuePollMinutes: 2,
      providers: {
        "claude-code": { binary: "C:\\tools\\claude.cmd", model: null, permissionMode: "auto" as const },
        "cursor-agent": { binary: "agent", model: null, permissionMode: "auto-review" as const, limitPatterns: [] },
      },
      updatedAt: "2026-11-30T10:00:00+08:00",
    };
    const docs = localDocs({ settings, accounts: [], repos: [], labelColors: {}, prompts: [], repoPrompts: new Map() }, "pc");
    expect(docs.get("settings/general")).toMatchObject({ providers: { "claude-code": { binaries: { pc: "C:\\tools\\claude.cmd" } } } });
    expect(JSON.stringify(docs.get("settings/general"))).not.toContain('"binary"');
  });

  it("the hash's known keys cover every field this build writes", () => {
    const settings = {
      basePrompt: "b",
      maxParallelTasks: 2,
      limitCooldownMinutes: 60,
      committers: [{ id: "c", name: "C", email: "c@example.com" }],
      defaultCommitterId: "c",
      commitAvatars: true,
      githubIssuePolling: true,
      githubIssuePollMinutes: 2,
      providers: {
        "claude-code": { binary: "claude", model: "opus", permissionMode: "auto" as const },
        "cursor-agent": { binary: "agent", model: "m", permissionMode: "auto-review" as const, limitPatterns: ["x"] },
        antigravity: { binary: "agy", model: "g", permissionMode: "skip-permissions" as const, limitPatterns: ["y"] },
      },
      updatedAt: "2026-11-30T10:00:00+08:00",
    };
    const repo = (id: string, host: string | null) => ({
      id,
      name: id,
      host,
      path: host ? "/home/me/x" : "/Users/me/x",
      defaultBranch: "main",
      accountChain: ["a"],
      committerId: "c",
      committerName: null,
      committerEmail: null,
      labels: ["l"],
      hidden: false,
      githubIssues: { mode: "label" as const, label: "ai", template: "t", closeOnFinish: true, since: null },
      createdAt: "2026-11-30T10:00:00+08:00",
      updatedAt: "2026-11-30T10:00:00+08:00",
    });
    const account = { id: "a", label: "A", provider: "claude-code", host: "box", binary: "claude", hidden: true, createdAt: "2026-11-30T10:00:00+08:00" };
    const docs = localDocs(
      {
        settings,
        accounts: [account],
        repos: [repo("local", null), repo("ssh", "box")],
        labelColors: { l: "red" },
        prompts: [],
        repoPrompts: new Map(),
      } as unknown as Parameters<typeof localDocs>[0],
      "mac",
    );
    for (const [path, data] of docs) expect(knownPart(path, data), path).toEqual(data);
  });
});
