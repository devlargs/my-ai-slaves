import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { antigravitySettings, type RawLine, type SettingsFile, type StreamEvent } from "@my-ai-slaves/shared";
import { runProcess, runToCompletion } from "../spawn";
import {
  type AccountContext,
  type AuthInfo,
  gitIdentityEnv,
  type LoginProfile,
  type ProviderAdapter,
  type RunHandle,
  type RunInput,
  type RunResult,
  type SpawnSpec,
} from "../types";
import { detectAntigravityLoggedOut } from "./detect-limit";
import { AntigravityStreamParser } from "./parse-stream";
import { exhaustedResetOf, parseAntigravityQuota } from "./quota";

/** Deny rule for the CLI's settings file: `git worktree` and anything after it (deny rules hold in every mode). */
export const ANTIGRAVITY_NO_WORKTREE = "command(git worktree)";

/**
 * The CLI's own settings folder (`~/.gemini/antigravity-cli`). `SLAVES_AGY_HOME` replaces it (tests). The CLI has
 * no variable that moves its home or login: its Google login is one keyring entry per computer.
 */
export function antigravityHome(): string {
  return process.env.SLAVES_AGY_HOME || join(homedir(), ".gemini", "antigravity-cli");
}

const binaryOf = (ctx: AccountContext, settings: SettingsFile) => ctx.account.binary ?? antigravitySettings(settings).binary;

const MODE_FLAGS: Record<ReturnType<typeof antigravitySettings>["permissionMode"], string[]> = {
  auto: ["--mode", "auto"],
  "accept-edits": ["--mode", "accept-edits"],
  "skip-permissions": ["--dangerously-skip-permissions"],
};

/** What goes on stdin: the prompt as one stream-json user message (the CLI's documented stdin input). */
export function stdinMessage(prompt: string): string {
  return `${JSON.stringify({ event: "user", message: { content: prompt } })}\n`;
}

export class AntigravityAdapter implements ProviderAdapter {
  readonly provider = "antigravity" as const;

  /** `agy` has no login command: its first screen asks how to sign in, and it keeps running once signed in. */
  readonly login: LoginProfile = {
    autoAnswers: [{ match: /Google OAuth/i, send: "\r" }],
    pollStatusMs: 3000,
    acceptsCode: true,
  };

  buildArgs(input: Pick<RunInput, "resume" | "addDirs" | "readOnly" | "plan">, settings: SettingsFile): string[] {
    const s = antigravitySettings(settings);
    const args = [
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      // Ask and Plan: its documented planning mode, never the auto-approve flag.
      ...(input.readOnly || input.plan ? ["--mode", "plan"] : MODE_FLAGS[s.permissionMode]),
    ];
    if (s.model) args.push("--model", s.model);
    if (input.resume) args.push("--conversation", input.resume.sessionId);
    for (const dir of input.addDirs ?? []) args.push("--add-dir", dir);
    return args;
  }

  /**
   * Local accounts: the CLI's settings file denies `git worktree` (tasks run in the repo as it's checked out),
   * every other key kept. A file that isn't JSON is left alone. Remote accounts keep the server's settings.
   */
  async prepare(ctx: AccountContext): Promise<void> {
    if (ctx.account.host) return;
    const dir = antigravityHome();
    const file = join(dir, "settings.json");
    let config: Record<string, any> = {};
    try {
      config = JSON.parse(await readFile(file, "utf8"));
      if (!config || typeof config !== "object" || Array.isArray(config)) return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return; // unreadable or not JSON: not ours to rewrite
    }
    const permissions = config.permissions && typeof config.permissions === "object" ? config.permissions : {};
    const deny: unknown[] = Array.isArray(permissions.deny) ? permissions.deny : [];
    if (deny.includes(ANTIGRAVITY_NO_WORKTREE)) return;
    config.permissions = { ...permissions, deny: [...deny, ANTIGRAVITY_NO_WORKTREE] };
    await mkdir(dir, { recursive: true });
    await writeFile(file, `${JSON.stringify(config, null, 2)}\n`);
  }

  run(input: RunInput, settings: SettingsFile): RunHandle {
    const handle = runProcess(
      {
        command: binaryOf(input, settings),
        args: this.buildArgs(input, settings),
        extraEnv: gitIdentityEnv(input.gitIdentity),
        cwd: input.cwd,
        host: input.account.host,
      },
      stdinMessage(input.prompt),
      new AntigravityStreamParser(antigravitySettings(settings).limitPatterns, Boolean(input.readOnly || input.plan)),
    );
    // After the run: the quota (for the account's usage bars, and a limit's reset time).
    const extra = new Set<(e: StreamEvent) => void>();
    const done = handle.done.then(async (result): Promise<RunResult> => {
      if (result.outcome === "not-started" || result.outcome === "cancelled") return result;
      const limits = await this.quota(input, settings);
      if (!limits) return result;
      for (const cb of extra) cb({ kind: "usage-limits", limits });
      if (result.outcome === "limit" && !result.limit.resetsAt) {
        return { ...result, limit: { ...result.limit, resetsAt: exhaustedResetOf(limits) } };
      }
      return result;
    });
    return {
      onStream(cb) {
        const off = handle.onStream(cb);
        extra.add(cb);
        return () => {
          off();
          extra.delete(cb);
        };
      },
      onRaw: (cb: (raw: RawLine) => void) => handle.onRaw(cb),
      done,
      cancel: () => handle.cancel(),
    };
  }

  private spec(ctx: AccountContext, settings: SettingsFile, args: string[]): SpawnSpec {
    return { command: binaryOf(ctx, settings), args, extraEnv: {}, cwd: ctx.configDir, host: ctx.account.host };
  }

  private async usage(ctx: AccountContext, settings: SettingsFile) {
    return runToCompletion(this.spec(ctx, settings, ["usage", "--json"]));
  }

  private async quota(ctx: AccountContext, settings: SettingsFile) {
    const out = await this.usage(ctx, settings);
    return out.code === 0 ? parseAntigravityQuota(out.stdout) : null;
  }

  loginCommand(ctx: AccountContext, settings: SettingsFile): SpawnSpec {
    return this.spec(ctx, settings, []); // its first screen offers the sign-in methods (see `login`)
  }

  /** No logout command: `/logout` only works inside the interactive CLI. */
  logoutCommand(): null {
    return null;
  }

  async checkAuth(ctx: AccountContext, settings: SettingsFile): Promise<AuthInfo> {
    const out = await this.usage(ctx, settings);
    if (out.code === 0) {
      return { state: "logged-in", email: null, plan: null, usageLimits: parseAntigravityQuota(out.stdout) };
    }
    if (detectAntigravityLoggedOut(`${out.stdout}\n${out.stderr}`)) return { state: "logged-out", email: null, plan: null };
    return { state: "unknown", email: null, plan: null };
  }
}
