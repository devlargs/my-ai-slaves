import { execFileSync } from "node:child_process";
import { realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repo, ServerMessage } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { gitDirs, RepoWatcher } from "../src/services/repo-watch";
import { WsHub } from "../src/ws/hub";
import { tempDir } from "./helpers";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });

async function gitRepo(): Promise<string> {
  const path = await tempDir();
  sh(path, "init", "-q", "-b", "main");
  sh(path, "config", "user.email", "test@example.com");
  sh(path, "config", "user.name", "Test");
  await writeFile(join(path, "a.txt"), "a\n");
  sh(path, "add", ".");
  sh(path, "commit", "-q", "-m", "init");
  return path;
}

const repoAt = (path: string, host: string | null = null) => ({ id: "r1", path, host }) as unknown as Repo;

/** Resolves once `changes` has grown past `count`, or fails after `ms`. */
function changeAfter(changes: string[], count: number, ms = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      if (changes.length > count) return resolve();
      if (Date.now() - started > ms) return reject(new Error("no change seen"));
      setTimeout(check, 25);
    };
    check();
  });
}

const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

describe("RepoWatcher", () => {
  it("tells about commits and branches made outside the app, once per burst, until released", async () => {
    const path = await gitRepo();
    const changes: string[] = [];
    const watcher = new RepoWatcher(async () => repoAt(path), (id) => changes.push(id), 100);
    const release = await watcher.acquire("r1");
    expect(watcher.watching("r1")).toBe(true);
    await settle(200);
    changes.length = 0;

    await writeFile(join(path, "b.txt"), "b\n");
    sh(path, "add", ".");
    sh(path, "commit", "-q", "-m", "from a terminal");
    await changeAfter(changes, 0);
    await settle();
    expect(changes).toEqual(["r1"]); // a commit writes many files: one refresh

    const seen = changes.length;
    sh(path, "branch", "feature/x");
    await changeAfter(changes, seen);

    release();
    expect(watcher.watching("r1")).toBe(false);
    await settle(200);
    const after = changes.length;
    sh(path, "checkout", "-q", "feature/x");
    await settle();
    expect(changes.length).toBe(after);
  });

  it("keeps one watch for several viewers and stops with the last one", async () => {
    const path = await gitRepo();
    const watcher = new RepoWatcher(async () => repoAt(path), () => {}, 50);
    const a = await watcher.acquire("r1");
    const b = await watcher.acquire("r1");
    a();
    a(); // twice is once
    expect(watcher.watching("r1")).toBe(true);
    b();
    expect(watcher.watching("r1")).toBe(false);
  });

  it("doesn't watch SSH repos or folders that aren't git checkouts", async () => {
    const path = await tempDir();
    const watcher = new RepoWatcher(async (id) => (id === "ssh" ? repoAt("/srv/app", "box") : repoAt(join(path, "nope"))), () => {});
    (await watcher.acquire("ssh"))();
    expect(watcher.watching("ssh")).toBe(false);
    await watcher.acquire("plain");
    expect(watcher.watching("plain")).toBe(false);
    watcher.closeAll();
  });

  it("finds the git folder a .git file points to", async () => {
    // Like a submodule: the checkout's .git is a file naming a git folder elsewhere.
    const checkout = await tempDir();
    const elsewhere = join(await tempDir(), "repo.git");
    sh(checkout, "init", "-q", "--separate-git-dir", elsewhere);
    const dirs = await gitDirs(checkout);
    expect(await realpath(dirs?.gitDir ?? "")).toBe(await realpath(elsewhere));
    expect(dirs?.commonDir).toBe(dirs?.gitDir);
  });
});

function fakeSocket() {
  const sent: ServerMessage[] = [];
  const handlers = new Map<string, (data?: unknown) => void>();
  const socket = {
    OPEN: 1,
    readyState: 1,
    send: (json: string) => sent.push(JSON.parse(json) as ServerMessage),
    on: (event: string, handler: (data?: unknown) => void) => handlers.set(event, handler),
  } as unknown as WebSocket;
  const say = async (message: object) => {
    handlers.get("message")?.(JSON.stringify(message));
    await new Promise((resolve) => setImmediate(resolve));
  };
  const close = () => handlers.get("close")?.();
  return { socket, sent, say, close };
}

describe("the repo-git topic", () => {
  function setup(hidden = new Set<string>()) {
    const watching = new Map<string, number>();
    const hub = new WsHub();
    hub.setSources({
      listQueue: async () => [],
      listAccounts: async () => [],
      replay: () => ({ events: [], raw: [] }),
      scriptRuns: () => [],
      repoShown: async (id) => !hidden.has(id),
      watchRepo: async (id) => {
        watching.set(id, (watching.get(id) ?? 0) + 1);
        return () => watching.set(id, (watching.get(id) ?? 1) - 1);
      },
    });
    return { hub, watching };
  }

  it("sends repo.changed only to open graphs of that repo, and stops watching when they close", async () => {
    const { hub, watching } = setup();
    const graph = fakeSocket();
    const other = fakeSocket();
    hub.handle(graph.socket);
    hub.handle(other.socket);
    await graph.say({ type: "subscribe", topic: "repo-git", repoId: "r1" });
    await graph.say({ type: "subscribe", topic: "repo-git", repoId: "r1" }); // a reconnect's re-send
    expect(watching.get("r1")).toBe(1);
    hub.repoChanged("r1");
    hub.repoChanged("r2");
    expect(graph.sent).toEqual([{ type: "repo.changed", repoId: "r1" }]);
    expect(other.sent).toEqual([]);

    await graph.say({ type: "unsubscribe", topic: "repo-git", repoId: "r1" });
    expect(watching.get("r1")).toBe(0);
    await other.say({ type: "subscribe", topic: "repo-git", repoId: "r1" });
    other.close();
    expect(watching.get("r1")).toBe(0);
  });

  it("refuses a hidden repo and closes an open graph when its repo is hidden", async () => {
    const hidden = new Set(["secret"]);
    const { hub, watching } = setup(hidden);
    const browser = fakeSocket();
    hub.handle(browser.socket);
    await browser.say({ type: "subscribe", topic: "repo-git", repoId: "secret" });
    expect(watching.get("secret")).toBeUndefined();

    await browser.say({ type: "subscribe", topic: "repo-git", repoId: "r1" });
    hidden.add("r1");
    await hub.recheckVisibility();
    expect(watching.get("r1")).toBe(0);
    expect(browser.sent).toContainEqual({ type: "repo.closed", repoId: "r1" });
    hub.repoChanged("r1");
    expect(browser.sent.filter((m) => m.type === "repo.changed")).toEqual([]);
  });
});
