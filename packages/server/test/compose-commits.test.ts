import { execFileSync } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createAdapters } from "../src/providers";
import type { RunHandle, RunInput, RunResult } from "../src/providers/types";
import { AccountService } from "../src/services/account-service";
import { HttpError, nullBroadcaster } from "../src/services/common";
import { COMPOSE_COMMITS_MESSAGE, ComposeCommits } from "../src/services/compose-commits";
import { RepoActions } from "../src/services/repo-actions";
import { RepoService } from "../src/services/repo-service";
import { openDataStores } from "../src/storage/data-stores";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const FAKE_CLAUDE = fakeCli("fake-claude");
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

async function setup(chain = ["work_1-claude", "work_2-claude"]) {
  await chmod(FAKE_CLAUDE, 0o755);
  const dir = await tempDir();
  const path = join(dir, "my-repo");
  await mkdir(path);
  sh(path, "init", "-q", "-b", "main");
  sh(path, "config", "user.email", "test@example.com");
  sh(path, "config", "user.name", "Test");
  await writeFile(join(path, "README.md"), "hello\n");
  sh(path, "add", ".");
  sh(path, "commit", "-q", "-m", "init");
  const promptLog = join(dir, "received.ndjson");
  process.env.FAKE_PROMPT_LOG = promptLog;
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger() });
  await stores.settings.update((s) => {
    s.providers["claude-code"].binary = FAKE_CLAUDE;
    s.basePrompt = "GLOBAL RULES";
  });
  const adapters = createAdapters();
  const accounts = new AccountService(stores, adapters, nullBroadcaster);
  for (const label of ["work_1-claude", "work_2-claude"]) await accounts.create(label, "claude-code");
  // create() checks each login in the background: let those checks land first, or one landing late (a slow CI
  // runner) would overwrite a test's markLoggedOut with "available".
  for (let start = Date.now(); (await accounts.listRaw()).some((a) => a.status === "unknown"); ) {
    if (Date.now() - start > 10000) throw new Error("timed out waiting for the login checks");
    await new Promise((r) => setTimeout(r, 20));
  }
  const repos = new RepoService(stores);
  const registered = await repos.register(path);
  const repo = await repos.update(registered.id, { accountChain: chain });
  const busy = new Set<string>();
  const actions = new RepoActions((id) => busy.has(id));
  const received = async () =>
    (await readFile(promptLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { label: string; cwd: string; prompt: string });
  return { dir, path, stores, adapters, accounts, repos, repo, actions, busy, received };
}

/** A run whose end the test decides. */
function heldRun(): { handle: RunHandle; end: (r: RunResult) => void } {
  let end: (r: RunResult) => void = () => {};
  const done = new Promise<RunResult>((resolve) => {
    end = resolve;
  });
  return { handle: { onStream: () => () => {}, onRaw: () => () => {}, done, cancel: async () => end({ outcome: "cancelled", sessionId: null }) }, end };
}

async function waitFor(fn: () => boolean, timeoutMs = 10000): Promise<void> {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("ComposeCommits", () => {
  it("runs the CLI in the repo with only the compose message, on the chain's first account", async () => {
    const s = await setup();
    const compose = new ComposeCommits({ stores: s.stores, accounts: s.accounts, adapters: s.adapters, actions: s.actions, busy: () => false });
    const started = await compose.start(s.repo);
    expect(started).toEqual({ composing: true, error: null });
    await waitFor(() => !compose.status(s.repo.id).composing);
    expect(compose.status(s.repo.id)).toEqual({ composing: false, error: null });
    const got = await s.received();
    expect(got).toHaveLength(1);
    expect(got[0]?.label).toBe("work_1-claude");
    expect(got[0]?.prompt).toBe(COMPOSE_COMMITS_MESSAGE);
    expect(COMPOSE_COMMITS_MESSAGE).toContain("git diff --cached");
    expect(COMPOSE_COMMITS_MESSAGE).toContain("keep the unstaged and untracked changes uncommitted");
    expect(COMPOSE_COMMITS_MESSAGE).toContain("Don't push");
    // No task: nothing was queued.
    expect((await s.stores.queue.read()).tasks).toEqual([]);
  });

  it("holds the repo: other graph actions are refused and a second compose too, until it ends", async () => {
    const s = await setup();
    const run = heldRun();
    const adapters = { ...s.adapters, "claude-code": { ...s.adapters["claude-code"], run: () => run.handle } };
    const compose = new ComposeCommits({ stores: s.stores, accounts: s.accounts, adapters, actions: s.actions, busy: () => false });
    await compose.start(s.repo);
    expect(s.actions.inFlight(s.repo.id)).toBe(true);
    await expect(s.actions.stage(s.repo, null)).rejects.toMatchObject({ status: 409 });
    await expect(compose.start(s.repo)).rejects.toMatchObject({ status: 409 });
    run.end({ outcome: "success", sessionId: null, resultText: "done", costUsd: null });
    await waitFor(() => !compose.status(s.repo.id).composing);
    expect(s.actions.inFlight(s.repo.id)).toBe(false);
    await expect(s.actions.stage(s.repo, null)).resolves.toBeUndefined();
  });

  it("moves on to the next account when one hits a usage limit, and marks it limited", async () => {
    const s = await setup();
    const used: string[] = [];
    const adapters = {
      ...s.adapters,
      "claude-code": {
        ...s.adapters["claude-code"],
        run: (input: RunInput): RunHandle => {
          used.push(input.account.id);
          const run = heldRun();
          run.end(
            input.account.id === "work_1-claude"
              ? { outcome: "limit", limit: { resetsAt: null, reason: "5-hour limit" }, sessionId: null }
              : { outcome: "success", sessionId: null, resultText: "ok", costUsd: null },
          );
          return run.handle;
        },
      },
    };
    const compose = new ComposeCommits({ stores: s.stores, accounts: s.accounts, adapters, actions: s.actions, busy: () => false });
    await compose.start(s.repo);
    await waitFor(() => !compose.status(s.repo.id).composing);
    expect(used).toEqual(["work_1-claude", "work_2-claude"]);
    expect(compose.status(s.repo.id).error).toBeNull();
    const limited = (await s.accounts.listRaw()).find((a) => a.id === "work_1-claude");
    expect(limited?.limitedUntil).toBeTruthy();
  });

  it("reports a failed run as the last compose's error", async () => {
    const s = await setup();
    const adapters = {
      ...s.adapters,
      "claude-code": {
        ...s.adapters["claude-code"],
        run: (): RunHandle => {
          const run = heldRun();
          run.end({ outcome: "failed", exitCode: 1, message: "boom", stderrTail: "" });
          return run.handle;
        },
      },
    };
    const compose = new ComposeCommits({ stores: s.stores, accounts: s.accounts, adapters, actions: s.actions, busy: () => false });
    await compose.start(s.repo);
    await waitFor(() => !compose.status(s.repo.id).composing);
    expect(compose.status(s.repo.id)).toEqual({ composing: false, error: "boom" });
  });

  it("is refused while a task runs in the repo, and when no account can run it", async () => {
    const s = await setup();
    const compose = new ComposeCommits({ stores: s.stores, accounts: s.accounts, adapters: s.adapters, actions: s.actions, busy: (id) => s.busy.has(id) });
    s.busy.add(s.repo.id);
    await expect(compose.start(s.repo)).rejects.toMatchObject({ status: 409 });
    s.busy.clear();
    for (const id of ["work_1-claude", "work_2-claude"]) await s.accounts.markLoggedOut(id);
    const refused = await compose.start(s.repo).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(HttpError);
    expect((refused as HttpError).status).toBe(400);
    expect(compose.status(s.repo.id).composing).toBe(false);
    expect(await s.received()).toEqual([]);
  });
});
