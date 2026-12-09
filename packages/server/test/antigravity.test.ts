import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { antigravitySettings, type LoginState, type SettingsFile, SettingsFile as SettingsSchema } from "@my-ai-slaves/shared";
import { LoginService } from "../src/login/login-service";
import { createAdapters } from "../src/providers";
import { ANTIGRAVITY_NO_WORKTREE, AntigravityAdapter, stdinMessage } from "../src/providers/antigravity/adapter";
import { AntigravityStreamParser, fromAntigravityUsage } from "../src/providers/antigravity/parse-stream";
import { exhaustedResetOf, parseAntigravityQuota } from "../src/providers/antigravity/quota";
import { childEnv } from "../src/security/child-env";
import { AccountService } from "../src/services/account-service";
import { localDocs } from "../src/services/cloud/docs";
import { nullBroadcaster } from "../src/services/common";
import { PromptAssembler } from "../src/services/prompt-assembler";
import { PromptLibrary } from "../src/services/prompt-library";
import { QueueService } from "../src/services/queue-service";
import { RepoGit } from "../src/services/repo-git";
import { RepoService } from "../src/services/repo-service";
import { AttachmentStore } from "../src/storage/attachment-store";
import { openDataStores } from "../src/storage/data-stores";
import { fakeCli, memoryLogger, tempDir } from "./helpers";

const FAKE_CLAUDE = fakeCli("fake-claude");
const FAKE_AGY = fakeCli("fake-agy");
const settings = (patch: Partial<NonNullable<SettingsFile["providers"]["antigravity"]>> | null = null): SettingsFile =>
  SettingsSchema.parse(patch ? { providers: { antigravity: patch } } : {});

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

let agyHome = "";
let agyState = "";
const savedEnv = { ...process.env };
beforeEach(async () => {
  agyHome = join(await tempDir(), "agy-home");
  agyState = join(await tempDir(), "agy-state");
  await mkdir(agyState, { recursive: true });
  process.env.SLAVES_AGY_HOME = agyHome;
  await chmod(FAKE_AGY, 0o755);
  await chmod(FAKE_CLAUDE, 0o755);
});
afterEach(() => {
  for (const key of ["SLAVES_AGY_HOME", "FAKE_AGY_STATE", "FAKE_AGY_USAGE", "FAKE_AGY_ARGS_LOG", "FAKE_PROMPT_LOG"]) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, timeoutMs = 10000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value as T;
    if (Date.now() - start > timeoutMs) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function setup(chain: string[]) {
  const dir = await tempDir();
  const promptLog = join(dir, "received.ndjson");
  process.env.FAKE_PROMPT_LOG = promptLog;
  const received = async () =>
    (await readFile(promptLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { cli: string; label: string; cwd: string; args: string[]; prompt: string; messages?: number });
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger() });
  await stores.settings.update((s) => {
    s.providers["claude-code"].binary = FAKE_CLAUDE;
    s.providers.antigravity = { ...antigravitySettings(s), binary: FAKE_AGY };
  });
  const adapters = createAdapters();
  const accounts = new AccountService(stores, adapters, nullBroadcaster);
  await accounts.create("work_1-claude", "claude-code");
  await accounts.create("me-gemini", "antigravity");
  const repos = new RepoService(stores);
  const path = join(dir, "repo");
  await mkdir(path);
  sh(path, "init", "-q", "-b", "main");
  sh(path, "config", "user.email", "test@example.com");
  sh(path, "config", "user.name", "Test");
  await writeFile(join(path, "README.md"), "hello\n");
  sh(path, "add", ".");
  sh(path, "commit", "-q", "-m", "init");
  const repo = await repos.register(path);
  await repos.update(repo.id, { accountChain: chain });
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
  return { stores, accounts, queue, repo, received, adapters };
}

const taskWith = (queue: QueueService, id: string, status: string) => () =>
  queue.list().then((ts) => ts.find((t) => t.id === id && t.status === status));

describe("Antigravity arguments", () => {
  const adapter = new AntigravityAdapter();
  const base = { resume: null, addDirs: [] as string[] };

  it("streams JSON both ways, in the Settings permission mode, with the Settings model", () => {
    expect(adapter.buildArgs(base, settings())).toEqual(["--input-format", "stream-json", "--output-format", "stream-json", "--mode", "auto"]);
    expect(adapter.buildArgs(base, settings({ permissionMode: "accept-edits" }))).toContain("accept-edits");
    const skip = adapter.buildArgs({ ...base, addDirs: ["/a", "/b"] }, settings({ permissionMode: "skip-permissions", model: "gemini-3.1-pro-high" }));
    expect(skip).toEqual([
      "--input-format", "stream-json", "--output-format", "stream-json", "--dangerously-skip-permissions",
      "--model", "gemini-3.1-pro-high", "--add-dir", "/a", "--add-dir", "/b",
    ]);
  });

  it("Ask and Plan use plan mode whatever the permission setting; a reply continues its conversation", () => {
    for (const mode of [{ readOnly: true }, { plan: true }]) {
      const args = adapter.buildArgs({ ...base, ...mode }, settings({ permissionMode: "skip-permissions" }));
      expect(args.slice(4)).toEqual(["--mode", "plan"]);
    }
    const reply = adapter.buildArgs({ ...base, resume: { sessionId: "conv-1", fromConfigDir: null } }, settings());
    expect(reply.slice(-2)).toEqual(["--conversation", "conv-1"]);
  });

  it("sends the prompt as one stream-json user message", () => {
    expect(JSON.parse(stdinMessage("line 1\n\"two\""))).toEqual({ event: "user", message: { content: "line 1\n\"two\"" } });
  });
});

describe("AntigravityStreamParser", () => {
  const ok = { code: 0, signal: null, spawnError: null };
  const fail = { code: 1, signal: null, spawnError: null };
  const line = (o: object) => JSON.stringify(o);

  it("turns steps into live output, takes the session and usage from the stream", () => {
    const p = new AntigravityStreamParser([]);
    const events = [
      line({ event: "init", conversation_id: "c1", init: { cwd: "/r", permission_mode: "auto", model: "gemini" } }),
      line({ event: "step_update", step_update: { step_index: 1, state: "ACTIVE", step_type: "agent_response", text_delta: "Hel" } }),
      line({ event: "step_update", step_update: { step_index: 1, state: "DONE", step_type: "agent_response", text_delta: "Hello" } }),
      line({ event: "step_update", step_update: { step_index: 2, state: "DONE", step_type: "tool", tool_name: "replace_file_content", tool_info: { name: "replace_file_content", parameters: { TargetFile: "/r/a.ts" }, error: { type: "x", message: "no match" } } } }),
      line({ event: "result", result: { status: "SUCCESS", response: "Hello", usage: { input_tokens: 7, output_tokens: 3, thinking_tokens: 2, cache_read_tokens: 4 } } }),
    ].flatMap((l) => p.onLine(l));
    expect(events).toEqual([
      { kind: "init", sessionId: "c1", model: "gemini", permissionMode: "auto" },
      { kind: "text-delta", text: "Hel" },
      { kind: "message", text: "Hello" }, // DONE repeated the whole text: not doubled
      { kind: "tool-start", callId: "step-2", tool: "replace_file_content", summary: "/r/a.ts" },
      { kind: "file-edit", path: "/r/a.ts" },
      { kind: "tool-end", callId: "step-2", ok: false, summary: "no match" },
      { kind: "turn-end" },
    ]);
    expect(p.settled).toBe(true);
    expect(p.finish(ok, "")).toEqual({ outcome: "success", sessionId: "c1", resultText: "Hello", costUsd: null });
    expect(p.usage).toEqual({ inputTokens: 7, outputTokens: 5, cacheReadTokens: 4, cacheWriteTokens: 0, costUsd: null });
  });

  it("the result decides, even for a CLI stopped after it", () => {
    const p = new AntigravityStreamParser([]);
    p.onLine(line({ event: "result", result: { status: "SUCCESS", response: "x" } }));
    expect(p.finish({ code: null, signal: "SIGINT", spawnError: null }, "").outcome).toBe("success");
  });

  it("reads a quota error as a limit and a sign-in error as logged out, only before any output", () => {
    const limited = new AntigravityStreamParser([]);
    limited.onLine(line({ event: "result", result: { status: "ERROR", error: { message: "RESOURCE_EXHAUSTED: Quota exceeded" } } }));
    expect(limited.finish(fail, "")).toMatchObject({ outcome: "limit", limit: { reason: "RESOURCE_EXHAUSTED: Quota exceeded" } });

    const out = new AntigravityStreamParser([]);
    out.onLine(line({ event: "result", result: { status: "ERROR", error: { message: "authentication required" } } }));
    expect(out.finish(fail, "").outcome).toBe("logged-out");

    const worked = new AntigravityStreamParser([]);
    worked.onLine(line({ event: "step_update", step_update: { step_index: 1, state: "DONE", step_type: "agent_response", text_delta: "Fixing the 429 handler" } }));
    worked.onLine(line({ event: "result", result: { status: "ERROR", error: { message: "HTTP 429 in tests" } } }));
    expect(worked.finish(fail, "")).toMatchObject({ outcome: "failed", message: "HTTP 429 in tests" });

    const custom = new AntigravityStreamParser(["plan exhausted"]);
    expect(custom.finish(fail, "quota exceeded\n").outcome).toBe("failed");
    expect(new AntigravityStreamParser(["plan exhausted", "("]).finish(fail, "Plan exhausted\n").outcome).toBe("limit");
  });

  // What `agy` printed for a command it can't ask permission for when headless (agy 1.5.27).
  const deniedStream = [
    line({ event: "init", conversation_id: "c9", init: { cwd: "/r" } }),
    line({ event: "step_update", step_update: { step_index: 1, state: "DONE", step_type: "agent_response", usage: { input_tokens: 10, output_tokens: 7 } } }),
    line({ event: "step_update", step_update: { step_index: 2, state: "ACTIVE", step_type: "tool", tool_name: "run_command", tool_info: { name: "run_command", parameters: { CommandLine: "ls -la" } } } }),
    line({ event: "step_update", step_update: { step_index: 2, state: "ERROR", step_type: "tool", tool_name: "run_command", tool_info: { name: "run_command", parameters: { CommandLine: "ls -la" }, error: { type: "TOOL_ERROR", message: "user denied permission to run command:\nls -la" } } } }),
    line({ event: "result", result: { conversation_id: "c9", status: "SUCCESS", response: "", num_turns: 1, denied_actions: [{ action: "command", display_name: "Bash" }] } }),
  ];

  it("ends a tool call on an ERROR step with its error", () => {
    const events = deniedStream.flatMap((l) => new AntigravityStreamParser([]).onLine(l));
    expect(events.filter((e) => e.kind === "tool-end")).toEqual([
      { kind: "tool-end", callId: "step-2", ok: false, summary: "user denied permission to run command: ls -la", output: "user denied permission to run command:\nls -la" },
    ]);
  });

  it("fails a run that only met denied permissions, saying how to allow them", () => {
    const p = new AntigravityStreamParser([]);
    for (const l of deniedStream) p.onLine(l);
    const result = p.finish(ok, "jetski: no output produced\n");
    expect(result).toMatchObject({ outcome: "failed", exitCode: 0 });
    const message = result.outcome === "failed" ? result.message : "";
    expect(message).toContain('denied the "command" permission');
    expect(message).toContain("skip-permissions in Settings");
    expect(message).not.toContain("permissions.allow"); // prefix-only rules let chained commands through

    const ask = new AntigravityStreamParser([], true);
    for (const l of deniedStream) ask.onLine(l);
    const askResult = ask.finish(ok, "");
    expect(askResult.outcome === "failed" && askResult.message).toContain("Ask and Plan run Gemini in plan mode");
    expect(askResult.outcome === "failed" && askResult.message).not.toContain("skip-permissions");
    expect(askResult.outcome === "failed" && askResult.message).toContain("queue it as a normal task");
    expect(askResult.outcome === "failed" && askResult.message).not.toContain("permissions.allow");
  });

  it("a reply despite a denied action still finishes", () => {
    const p = new AntigravityStreamParser([]);
    for (const l of deniedStream.slice(0, -1)) p.onLine(l);
    p.onLine(line({ event: "step_update", step_update: { step_index: 3, state: "DONE", step_type: "agent_response", text_delta: "I couldn't list the files." } }));
    p.onLine(line({ event: "result", result: { status: "SUCCESS", response: "", denied_actions: [{ action: "command" }] } }));
    expect(p.finish(ok, "").outcome).toBe("success");
  });

  it("maps the result's usage: thinking counts as output, nothing for an empty one", () => {
    expect(fromAntigravityUsage({ input_tokens: 100, output_tokens: 20, thinking_tokens: 5, cache_read_tokens: 50, total_tokens: 175 })).toEqual({
      inputTokens: 100, outputTokens: 25, cacheReadTokens: 50, cacheWriteTokens: 0, costUsd: null,
    });
    expect(fromAntigravityUsage({})).toBeNull();
    expect(fromAntigravityUsage(undefined)).toBeNull();
  });
});

describe("Antigravity quota", () => {
  const now = new Date("2026-12-09T10:00:00Z");

  it("keeps the most-used five-hour and weekly windows across model groups", () => {
    const limits = parseAntigravityQuota(
      JSON.stringify({
        quotas: [
          { modelGroup: "Gemini Pro", limit: "Five-hour limit", remainingFraction: 0.3, resetTime: "2026-12-09T15:00:00Z" },
          { modelGroup: "Gemini Pro", limit: "Weekly limit", remaining: "90%", resetTime: "2026-12-14T00:00:00Z" },
          { modelGroup: "Gemini Flash", limit: "Five-hour limit", remainingFraction: 0.8, resetTime: "2026-12-09T14:00:00Z" },
        ],
      }),
      now,
    );
    expect(limits?.session?.utilization).toBeCloseTo(0.7);
    expect(Date.parse(limits!.session!.resetsAt)).toBe(Date.parse("2026-12-09T15:00:00Z"));
    expect(limits?.weekly?.utilization).toBeCloseTo(0.1);
  });

  it("reads used percentages and epoch resets; unreadable output gives nothing", () => {
    const limits = parseAntigravityQuota(JSON.stringify([{ window: "5h", usedPercent: 42, resetsAt: 1765300000 }]), now);
    expect(limits?.session?.utilization).toBeCloseTo(0.42);
    expect(limits?.weekly).toBeNull();
    expect(parseAntigravityQuota("not json", now)).toBeNull();
    expect(parseAntigravityQuota(JSON.stringify({ credits: 42 }), now)).toBeNull();
  });

  it("a used-up window gives the limit's reset time", () => {
    const limits = parseAntigravityQuota(
      JSON.stringify([
        { limit: "five hour", remaining: 0, reset: "2026-12-09T15:00:00Z" },
        { limit: "weekly", remaining: 0.5, reset: "2026-12-14T00:00:00Z" },
      ]),
      now,
    );
    expect(Date.parse(exhaustedResetOf(limits, now)!)).toBe(Date.parse("2026-12-09T15:00:00Z"));
    expect(exhaustedResetOf(null, now)).toBeNull();
  });
});

describe("Antigravity worktree deny rule", () => {
  const adapter = new AntigravityAdapter();
  const ctx = (host: string | null) => ({ account: { host } as never, configDir: host ? null : "/x" });

  it("creates the settings file, or merges into it keeping every other key", async () => {
    const file = join(agyHome, "settings.json");
    await adapter.prepare(ctx(null));
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ permissions: { deny: [ANTIGRAVITY_NO_WORKTREE] } });

    await writeFile(file, JSON.stringify({ theme: "dark", permissions: { allow: ["command(git)"], deny: ["command(sudo)"] } }));
    await adapter.prepare(ctx(null));
    await adapter.prepare(ctx(null));
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({
      theme: "dark",
      permissions: { allow: ["command(git)"], deny: ["command(sudo)", ANTIGRAVITY_NO_WORKTREE] },
    });
  });

  it("leaves a file that isn't JSON, and a remote account's server, alone", async () => {
    const file = join(agyHome, "settings.json");
    await mkdir(agyHome, { recursive: true });
    await writeFile(file, "{ // comments\n}");
    await adapter.prepare(ctx(null));
    expect(await readFile(file, "utf8")).toBe("{ // comments\n}");
    process.env.SLAVES_AGY_HOME = join(agyHome, "other");
    await adapter.prepare(ctx("box"));
    expect(existsSync(join(agyHome, "other"))).toBe(false);
  });
});

describe("Antigravity runs in the queue", () => {
  it("runs a task: prompt on stdin, live output, tokens recorded, quota bars kept", async () => {
    const { queue, repo, received, stores, accounts } = await setup(["me-gemini"]);
    const task = await queue.create({ repo: repo.id, message: "add a file" });
    await waitFor(taskWith(queue, task.id, "needs-review"));

    const [call] = await received();
    expect(call).toMatchObject({ cli: "agy", prompt: "add a file", messages: 1 });
    expect(call!.args.join(" ")).not.toContain("add a file");
    expect(sh(repo.path, "status", "--porcelain")).toContain("out-agy.txt");

    const history = await stores.activity.forTask(task.id);
    expect(history.find((e) => e.event === "finished")?.data?.usage).toEqual({
      inputTokens: 100, outputTokens: 25, cacheReadTokens: 50, cacheWriteTokens: 0, costUsd: null,
    });
    expect(stores.activity.usageRecords().filter((r) => r.taskId === task.id)).toHaveLength(1);
    const view = await waitFor(async () => (await accounts.list()).find((a) => a.id === "me-gemini" && a.usageLimits));
    expect(view.usageLimits?.session?.utilization).toBeCloseTo(0.7);
    expect(view.usageLimits?.weekly?.utilization).toBeCloseTo(0.1);
    expect(queue.replay(task.id).events.some((e) => (e.kind as string) === "usage-limits")).toBe(false);
    // The worktree deny rule was put in place before the run.
    expect(JSON.parse(await readFile(join(agyHome, "settings.json"), "utf8")).permissions.deny).toContain(ANTIGRAVITY_NO_WORKTREE);
  });

  it("falls back from Claude to Gemini, and is limited until its used-up window resets", async () => {
    const { queue, repo, received, accounts, stores } = await setup(["work_1-claude", "me-gemini"]);
    const first = await queue.create({ repo: repo.id, message: "LIMIT:work_1-claude go" });
    const done = await waitFor(taskWith(queue, first.id, "needs-review"));
    expect(done.currentAccount).toBe("me-gemini");
    expect((await received()).map((c) => c.cli)).toEqual(["claude", "agy"]);
    await queue.markFinished(first.id);

    process.env.FAKE_AGY_USAGE = JSON.stringify([{ limit: "Five-hour limit", remainingFraction: 0, resetTime: "2099-01-01T15:00:00Z" }]);
    await accounts.clearLimit("work_1-claude").catch(() => undefined);
    await stores.repos.update((f) => {
      f.repos[0]!.accountChain = ["me-gemini"];
    });
    const second = await queue.create({ repo: repo.id, message: "LIMIT:agy go" });
    const gemini = await waitFor(async () => (await accounts.list()).find((a) => a.id === "me-gemini" && a.status === "limited"));
    expect(Date.parse(gemini.limitedUntil!)).toBe(Date.parse("2099-01-01T15:00:00Z"));
    expect(gemini.lastLimitReason).toContain("Quota exceeded");
    await queue.cancel(second.id).catch(() => undefined);
  });

  it("stops a CLI that keeps running after its result", async () => {
    const { queue, repo } = await setup(["me-gemini"]);
    const started = Date.now();
    const task = await queue.create({ repo: repo.id, message: "LINGER please" });
    await waitFor(taskWith(queue, task.id, "needs-review"), 15000);
    expect(Date.now() - started).toBeLessThan(14000);
  }, 20000);
});

describe("Gemini accounts", () => {
  it("one local account per computer; one per host on a server, running its `agy`", async () => {
    const { accounts } = await setup(["me-gemini"]);
    await expect(accounts.create("second-gemini", "antigravity")).rejects.toThrow(/Only one Gemini account is supported/);
    const remote = await accounts.create("box-gemini", "antigravity", "box");
    expect(remote.binary).toBe("agy");
    await expect(accounts.create("box2-gemini", "antigravity", "box")).rejects.toThrow("box already has a Gemini account");
  });

  it("deleting the local account runs no logout and removes its folder", async () => {
    const argsLog = join(agyState, "args.ndjson");
    process.env.FAKE_AGY_ARGS_LOG = argsLog;
    const { accounts, stores } = await setup(["me-gemini"]);
    const folder = join(stores.paths.cliConfigDir, "me-gemini");
    expect(existsSync(folder)).toBe(true);
    await writeFile(argsLog, "");
    await accounts.remove("me-gemini");
    expect(existsSync(folder)).toBe(false);
    expect((await readFile(argsLog, "utf8")).trim()).toBe("");
  });

  it("a second local Gemini account from the cloud is kept blocked", async () => {
    const { accounts } = await setup(["me-gemini"]);
    await accounts.applySynced({ id: "mac-gemini", label: "mac-gemini", provider: "antigravity", host: null, binary: null, hidden: false });
    const view = (await accounts.list()).find((a) => a.id === "mac-gemini");
    expect(view?.blocked).toMatch(/^Only one Gemini account can log in/);
    expect(view?.status).toBe("logged-out");
  });

  it("the status check is `agy usage --json` and keeps the quota it reports", async () => {
    process.env.FAKE_AGY_STATE = agyState;
    const { accounts } = await setup(["me-gemini"]);
    expect((await accounts.checkAuth("me-gemini")).status).toBe("logged-out");
    await writeFile(join(agyState, "signed-in"), "yes");
    const view = await accounts.checkAuth("me-gemini");
    expect(view.status).toBe("available");
    expect(view.usageLimits?.session?.utilization).toBeCloseTo(0.7);
  });
});

describe("Gemini login", () => {
  async function loginSetup() {
    process.env.FAKE_AGY_STATE = agyState;
    const { accounts, stores, adapters } = await setup(["me-gemini"]);
    const updates: LoginState[] = [];
    const loggedIn: string[] = [];
    const logins = new LoginService(stores, accounts, adapters, {
      loginUpdated: (s) => updates.push(s),
      onLoggedIn: (id) => loggedIn.push(id),
    });
    return { logins, loggedIn };
  }
  const waitForState = (logins: LoginService, id: string, check: (s: LoginState) => boolean) =>
    waitFor(async () => {
      const s = logins.get(id);
      return check(s) ? s : null;
    }, 12000);

  it("picks Google OAuth, shows the link and finishes once the status says signed in", async () => {
    const { logins, loggedIn } = await loginSetup();
    const started = await logins.start("me-gemini");
    expect(started.acceptsCode).toBe(true);
    const open = await waitForState(logins, started.loginId, (s) => s.status === "open-url");
    expect(open.url).toBe("https://accounts.google.com/o/oauth2/auth?client_id=fake&state=x");
    const done = await waitForState(logins, started.loginId, (s) => s.status === "success");
    expect(done.message).toBe("Logged in.");
    expect(loggedIn).toEqual(["me-gemini"]);
  }, 20000);

  it("an already signed-in CLI finishes at the first status check", async () => {
    await writeFile(join(agyState, "signed-in"), "yes");
    const { logins } = await loginSetup();
    const started = await logins.start("me-gemini");
    const done = await waitForState(logins, started.loginId, (s) => s.status === "success");
    expect(done.url).toBeNull();
  }, 20000);
});

describe("Gemini settings and keys", () => {
  it("an older settings file has no Gemini settings, and defaults fill in", () => {
    const parsed = SettingsSchema.parse({});
    expect(parsed.providers.antigravity).toBeUndefined();
    expect(antigravitySettings(parsed)).toEqual({ binary: "agy", model: null, permissionMode: "auto", limitPatterns: [] });
  });

  it("syncs Gemini settings only once they exist", () => {
    const base = SettingsSchema.parse({});
    const data = { accounts: [], repos: [], labelColors: {}, prompts: [], repoPrompts: new Map() };
    const without = localDocs({ settings: base, ...data } as never, "mac").get("settings/general") as { providers: object };
    expect(without.providers).not.toHaveProperty("antigravity");
    const withGemini = SettingsSchema.parse({ providers: { antigravity: { model: "gemini-3.1-pro-high" } } });
    const doc = localDocs({ settings: withGemini, ...data } as never, "mac").get("settings/general") as { providers: Record<string, unknown> };
    expect(doc.providers.antigravity).toEqual({ model: "gemini-3.1-pro-high", permissionMode: "auto", limitPatterns: [], binaries: { mac: "agy" } });
  });

  it("Gemini API keys never reach a child process", () => {
    const env = childEnv({}, { PATH: "/bin", GEMINI_API_KEY: "k", GOOGLE_API_KEY: "g" });
    expect(env).toEqual({ PATH: "/bin" });
  });
});
