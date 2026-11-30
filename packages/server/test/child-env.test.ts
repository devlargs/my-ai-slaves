import { execFileSync } from "node:child_process";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repo } from "@my-ai-slaves/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runToCompletion } from "../src/providers/spawn";
import { childEnv } from "../src/security/child-env";
import { RepoActions } from "../src/services/repo-actions";
import { scriptEnv } from "../src/services/script-service";
import { tempDir } from "./helpers";

// What the desktop app (and `npm run dev`) put into the server's own env.
const APP_ENV: Record<string, string> = {
  NODE_ENV: "production",
  ELECTRON_RUN_AS_NODE: "1",
  SLAVES_DATA_DIR: "/tmp/the-real-data",
  SLAVES_PORT: "3999",
  SLAVES_WEB_DIR: "/tmp/web",
  npm_lifecycle_event: "dev",
  INIT_CWD: "/tmp",
  ANTHROPIC_API_KEY: "sk-secret",
};
const LEAKED = /^(NODE_ENV|ELECTRON_RUN_AS_NODE|SLAVES_\w+|npm_\w+|INIT_CWD|ANTHROPIC_API_KEY)=/im;

let saved: Record<string, string | undefined> = {};
beforeEach(() => {
  saved = {};
  for (const [key, value] of Object.entries(APP_ENV)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
});
afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("child env (issue #46)", () => {
  it("drops the app's own variables and credentials, keeps the rest and the extras", () => {
    const env = childEnv({ CLAUDE_CONFIG_DIR: "/cfg" });
    for (const key of Object.keys(APP_ENV)) expect(env[key]).toBeUndefined();
    expect(env.CLAUDE_CONFIG_DIR).toBe("/cfg");
    expect(env.PATH ?? env.Path).toBeTruthy();
    expect(scriptEnv()).toEqual(childEnv());
  });

  it("a CLI the app starts never sees them", async () => {
    const out = await runToCompletion({
      command: process.execPath,
      args: ["-e", "process.stdout.write(Object.entries(process.env).map((e) => e.join('=')).join('\\n'))"],
      extraEnv: { CLAUDE_CONFIG_DIR: "/cfg" },
      cwd: null,
      host: null,
    });
    expect(out.code).toBe(0);
    expect(out.stdout).not.toMatch(LEAKED);
    expect(out.stdout).toMatch(/^CLAUDE_CONFIG_DIR=\/cfg$/m);
  });

  it("a git hook run by a graph action never sees them", async () => {
    const path = await tempDir();
    const sh = (...args: string[]) => execFileSync("git", args, { cwd: path, encoding: "utf8" });
    sh("init", "-q", "-b", "main");
    sh("config", "user.email", "test@example.com");
    sh("config", "user.name", "Test");
    const log = join(path, ".git", "hook-env.txt");
    const hook = join(path, ".git", "hooks", "pre-commit");
    await writeFile(hook, `#!/bin/sh\nenv > "${log.replace(/\\/g, "/")}"\n`);
    await chmod(hook, 0o755);
    await writeFile(join(path, "a.txt"), "a\n");
    sh("add", ".");
    const repo = { id: "r", path, host: null, defaultBranch: "main" } as unknown as Repo;
    await new RepoActions().commit(repo, { summary: "first" }, null);
    const env = await readFile(log, "utf8");
    expect(env).toMatch(/^PATH=/m);
    expect(env).not.toMatch(LEAKED);
  });
});
