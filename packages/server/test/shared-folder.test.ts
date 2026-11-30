import { access, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdapterRegistry } from "../src/providers";
import { AccountService } from "../src/services/account-service";
import { ActivityLog } from "../src/storage/activity-log";
import { openDataStores } from "../src/storage/data-stores";
import { memoryLogger } from "./helpers";

// One data folder shared by a Mac and a PC (a folder on Google Drive): each platform sees its own
// repo paths, CLI commands, subscription status, cloud sync files and CLI logins.

const MAC_PATH = "/Users/me/code/app";
const PC_PATH = "C:\\code\\app";

const repo = (path: string) => ({
  id: "app",
  name: "app",
  path,
  defaultBranch: "main",
  createdAt: "2026-11-01T10:00:00.000+08:00",
  updatedAt: "2026-11-01T10:00:00.000+08:00",
});
const account = {
  id: "work",
  label: "work",
  provider: "claude-code",
  configDir: "cli-config/work",
  status: "available",
  createdAt: "2026-11-01T10:00:00.000+08:00",
  updatedAt: "2026-11-01T10:00:00.000+08:00",
};

const exists = (p: string) =>
  access(p).then(
    () => true,
    () => false,
  );

describe("a data folder shared by a Mac and a PC", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "slaves-shared-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const open = (platform: NodeJS.Platform) => openDataStores({ dataDir: dir, logger: memoryLogger(), platform }).then((r) => r.stores);

  async function macFolder() {
    await writeFile(join(dir, "repos.json"), JSON.stringify({ repos: [repo(MAC_PATH)] }));
    await writeFile(join(dir, "accounts.json"), JSON.stringify({ accounts: [account] }));
    await writeFile(
      join(dir, "settings.json"),
      JSON.stringify({ providers: { "claude-code": { binary: "/opt/homebrew/bin/claude" }, "cursor-agent": {} } }),
    );
    await writeFile(join(dir, "cloud.json"), JSON.stringify({ machineId: "mac-machine-id", machineName: "Mac" }));
  }

  it("a folder one platform uses gets no new file or folder", async () => {
    await macFolder();
    await open("darwin");
    const before = (await readdir(dir)).sort();
    const mac = await open("darwin");
    expect(mac.platform).toMatchObject({ here: "mac", root: "mac", ownDir: null });
    expect(mac.paths.cliConfigDir).toBe(join(dir, "cli-config"));
    expect(mac.paths.cloud).toBe(join(dir, "cloud.json"));
    expect((await readdir(dir)).sort()).toEqual(before);
  });

  it("the PC keeps its own part in windows/, and the Mac's files stay the Mac's", async () => {
    await macFolder();
    const pc = await open("win32");
    expect(pc.platform).toMatchObject({ here: "windows", root: "mac", ownDir: join(dir, "windows") });
    expect(JSON.parse(await readFile(join(dir, "platforms.json"), "utf8"))).toMatchObject({ root: "mac" });
    // Its logins and cloud sync are its own (the Mac's machine id and Firebase login aren't read).
    expect(pc.paths.cliConfigDir).toBe(join(dir, "windows", "cli-config"));
    expect(pc.paths.cloud).toBe(join(dir, "windows", "cloud.json"));
    expect(pc.paths.cloudSession).toBe(join(dir, "windows", "cloud-session.json"));
    expect((await pc.cloud.read()).machineId).toBeNull();

    // Repo path: the PC sets its own; the Mac's stays in repos.json.
    await pc.repos.update((f) => {
      (f.repos[0] as { path: string }).path = PC_PATH;
    });
    expect((await pc.repos.read()).repos[0]?.path).toBe(PC_PATH);
    expect(JSON.parse(await readFile(join(dir, "repos.json"), "utf8")).repos[0].path).toBe(MAC_PATH);

    // Subscription status: logged out on the PC, still available on the Mac.
    expect((await pc.accounts.read()).accounts[0]?.status).toBe("unknown");
    await pc.accounts.update((f) => {
      (f.accounts[0] as { status: string }).status = "logged-out";
    });
    expect((await pc.accounts.read()).accounts[0]?.status).toBe("logged-out");

    // CLI command: the Mac's Homebrew path means nothing on the PC.
    expect((await pc.settings.read()).providers["claude-code"].binary).toBe("claude");
    await pc.settings.update((s) => {
      s.providers["claude-code"].binary = "C:\\tools\\claude.exe";
      s.maxParallelTasks = 3; // shared settings stay shared
    });

    const mac = await open("darwin");
    expect(mac.platform).toMatchObject({ here: "mac", root: "mac", ownDir: null });
    expect((await mac.repos.read()).repos[0]?.path).toBe(MAC_PATH);
    expect((await mac.accounts.read()).accounts[0]?.status).toBe("available");
    const macSettings = await mac.settings.read();
    expect(macSettings.providers["claude-code"].binary).toBe("/opt/homebrew/bin/claude");
    expect(macSettings.maxParallelTasks).toBe(3);
    expect((await mac.cloud.read()).machineId).toBe("mac-machine-id");
    expect((await pc.settings.read()).providers["claude-code"].binary).toBe("C:\\tools\\claude.exe");

    // A repo added on the PC: the Mac sees it (with the PC's path, which it can't use until it sets its own).
    await pc.repos.update((f) => {
      f.repos.push({ ...(f.repos[0] as (typeof f.repos)[number]), id: "pc-only", name: "pc-only", path: "C:\\code\\pc-only" });
    });
    const seen = (await mac.repos.read()).repos.map((r) => [r.id, r.path]);
    expect(seen).toEqual([
      ["app", MAC_PATH],
      ["pc-only", "C:\\code\\pc-only"],
    ]);
    expect(await exists(join(dir, "mac"))).toBe(false);
  });

  it("updates that overlap on the PC's own part all land", async () => {
    await macFolder();
    const ids = ["a", "b", "c", "d", "e"];
    await writeFile(join(dir, "accounts.json"), JSON.stringify({ accounts: ids.map((id) => ({ ...account, id, label: id, configDir: `cli-config/${id}` })) }));
    await writeFile(join(dir, "repos.json"), JSON.stringify({ repos: ids.map((id) => ({ ...repo(`${MAC_PATH}-${id}`), id, name: id })) }));
    const pc = await open("win32");

    await Promise.all(
      ids.map((id) =>
        pc.accounts.update((f) => {
          const a = f.accounts.find((x) => x.id === id) as { status: string; limitedUntil: string | null };
          a.status = "limited";
          a.limitedUntil = "2026-12-01T10:00:00.000Z";
        }),
      ),
    );
    await Promise.all(
      ids.map((id) =>
        pc.repos.update((f) => {
          (f.repos.find((x) => x.id === id) as { path: string }).path = `C:\\code\\${id}`;
        }),
      ),
    );
    const accounts = (await pc.accounts.read()).accounts;
    expect(accounts.map((a) => [a.status, a.limitedUntil])).toEqual(ids.map(() => ["limited", "2026-12-01T10:00:00.000Z"]));
    expect((await pc.repos.read()).repos.map((r) => r.path)).toEqual(ids.map((id) => `C:\\code\\${id}`));

    // A failed update doesn't stop the ones after it.
    await expect(
      pc.accounts.update(() => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await pc.accounts.update((f) => {
      (f.accounts[0] as { status: string }).status = "logged-out";
    });
    expect((await pc.accounts.read()).accounts[0]?.status).toBe("logged-out");
  });

  it("the start-up login check on the PC marks every logged-in account available", async () => {
    await macFolder();
    const ids = ["a", "b", "c"];
    await writeFile(join(dir, "accounts.json"), JSON.stringify({ accounts: ids.map((id) => ({ ...account, id, label: id, configDir: `cli-config/${id}` })) }));
    const pc = await open("win32");
    const loggedIn = { checkAuth: async () => ({ state: "logged-in" }) };
    const service = new AccountService(pc, { "claude-code": loggedIn, "cursor-agent": loggedIn } as unknown as AdapterRegistry, {
      publish: () => undefined,
    } as never);
    await service.checkAll();
    expect((await pc.accounts.read()).accounts.map((a) => a.status)).toEqual(["available", "available", "available"]);
  });

  it("without cloud sync, the repo paths tell whose folder it is", async () => {
    await writeFile(join(dir, "repos.json"), JSON.stringify({ repos: [repo(PC_PATH)] }));
    const mac = await open("darwin");
    expect(mac.platform).toMatchObject({ here: "mac", root: "windows", ownDir: join(dir, "mac") });
    const pc = await open("win32");
    expect(pc.platform).toMatchObject({ here: "windows", root: "windows", ownDir: null });
  });

  it("a queue change made by the other computer reaches this one's page, and its own changes don't count", async () => {
    await macFolder();
    const mac = await open("darwin");
    const pc = await open("win32");
    let heard = 0;
    mac.onQueueChangedElsewhere(() => heard++);
    const stop = mac.watchQueue();
    try {
      // The Mac's own write: not news.
      await mac.queue.update((q) => {
        q.nextTaskNumber += 1;
      });
      await new Promise((r) => setTimeout(r, 600));
      expect(heard).toBe(0);

      // The PC marks a task finished (writes the shared queue.json): the folder watcher notices.
      await pc.queue.update((q) => {
        q.nextTaskNumber += 1;
      });
      const deadline = Date.now() + 5000;
      while (heard === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
      expect(heard).toBe(1);
      expect((await mac.queue.read()).nextTaskNumber).toBe((await pc.queue.read()).nextTaskNumber);
    } finally {
      stop();
    }
  });

  it("after a take over, a queue change the cloud drive brings late still reaches the page", async () => {
    await macFolder();
    const pc = (await openDataStores({ dataDir: dir, logger: memoryLogger(), platform: "win32", queueRecheckDelaysMs: [0, 150, 400] }))
      .stores;
    const mac = await open("darwin");
    let heard = 0;
    pc.onQueueChangedElsewhere(() => heard++);
    await pc.queue.read();
    // The PC takes over (no folder watcher, its window already in front): it looks at the queue again…
    pc.recheckQueue();
    await new Promise((r) => setTimeout(r, 50));
    expect(heard).toBe(0);
    // …and the Mac's draft only lands in the shared folder a moment later.
    await mac.queue.update((q) => {
      q.nextTaskNumber += 1;
    });
    const deadline = Date.now() + 2000;
    while (heard === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    expect(heard).toBe(1);
    expect((await pc.queue.read()).nextTaskNumber).toBe((await mac.queue.read()).nextTaskNumber);
  });

  it("without the watcher, the next read of the queue still tells", async () => {
    await macFolder();
    const mac = await open("darwin");
    const pc = await open("win32");
    let heard = 0;
    mac.onQueueChangedElsewhere(() => heard++);
    await pc.queue.update((q) => {
      q.nextTaskNumber += 5;
    });
    await mac.queue.read();
    await new Promise((r) => setImmediate(r));
    expect(heard).toBe(1);
  });

  describe("the activity log, written by both computers", () => {
    const usage = { inputTokens: 10, outputTokens: 5 };
    const log = (maxBytes?: number) => new ActivityLog({ dir: join(dir, "activity"), logger: memoryLogger(), maxBytes });
    const runTask = async (on: ActivityLog, taskId: string) => {
      await on.append({ taskId, repo: "app", event: "queued", account: null, detail: "", data: { title: `${taskId} title`, message: "x".repeat(200) } });
      await on.append({ taskId, repo: "app", event: "started", account: "work", detail: "", data: { ref: "main" } });
      await on.append({ taskId, repo: "app", event: "finished", account: "work", detail: "", data: { usage } });
      await on.append({ taskId, repo: "app", event: "marked-finished", account: null, detail: "", data: {} });
    };
    const ids = (on: ActivityLog) => on.taskSummaries().map((s) => s.taskId).sort();

    it("after a take over the active computer sees the other's tasks, and a restart counts each once", async () => {
      const mac = log();
      const pc = log();
      await mac.init();
      await pc.init();
      await mac.append({ taskId: "old", repo: "app", event: "marked-finished", account: null, detail: "", data: {} });
      await runTask(mac, "t1"); // the Mac was active
      // The PC takes over without a restart: its History has the Mac's task.
      expect((await pc.forTask("t1")).map((e) => e.event)).toEqual(["queued", "started", "finished", "marked-finished"]);
      expect(ids(pc)).toEqual(["old", "t1"]);
      expect(pc.taskSummaries().find((s) => s.taskId === "t1")?.queued).toEqual({ title: "t1 title", message: "x".repeat(200) });
      await runTask(pc, "t2");
      await mac.close();
      await pc.close();

      for (const restarted of [log(), log()]) {
        await restarted.init();
        expect(ids(restarted)).toEqual(["old", "t1", "t2"]);
        expect(restarted.usageRecords().map((r) => r.taskId)).toEqual(["t1", "t2"]);
        expect((await restarted.forTask("t1")).length).toBe(4);
        expect((await restarted.forTask("t2")).length).toBe(4);
        await restarted.close();
      }
    });

    it("whichever computer saves the index last, nothing is lost or counted twice", async () => {
      const mac = log();
      const pc = log();
      await mac.init();
      await pc.init();
      await runTask(mac, "t1");
      await runTask(pc, "t2");
      await runTask(mac, "t3");
      await pc.close(); // the PC never looked at the file after its own task
      await mac.close();
      const again = log();
      await again.init();
      expect(ids(again)).toEqual(["t1", "t2", "t3"]);
      expect(again.usageRecords().map((r) => r.taskId)).toEqual(["t1", "t2", "t3"]);
      expect((await again.readAll()).map((e) => e.taskId)).toEqual([
        ...Array(4).fill("t1"),
        ...Array(4).fill("t2"),
        ...Array(4).fill("t3"),
      ]);
    });

    it("a file the other computer started is picked up and written to", async () => {
      const mac = log(1200);
      const pc = log(1200);
      await mac.init();
      await pc.init();
      await runTask(mac, "t1");
      await runTask(mac, "t2"); // rotates to a new file on the Mac
      await pc.refresh();
      expect(pc.currentFile).toBe(mac.currentFile);
      expect(ids(pc)).toEqual(["t1", "t2"]);
      await runTask(pc, "t3");
      await mac.close();
      await pc.close();
      const again = log(1200);
      await again.init();
      expect(ids(again)).toEqual(["t1", "t2", "t3"]);
      expect(again.usageRecords().map((r) => r.taskId)).toEqual(["t1", "t2", "t3"]);
    });
  });
});
