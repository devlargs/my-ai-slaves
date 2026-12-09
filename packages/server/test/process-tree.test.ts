import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClaudeStreamParser } from "../src/providers/claude-code/parse-stream";
import { runProcess } from "../src/providers/spawn";
import { remoteTreeKillScript, scriptOn } from "../src/remote/machine";

// A stand-in CLI that starts a background process (what an agent's `npm run dev &` does) and keeps running.
const CLI = `
const { spawn } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const bg = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
writeFileSync(process.env.PID_FILE, String(bg.pid));
console.log(JSON.stringify({ type: "system", subtype: "init", session_id: "s1", permissionMode: "default" }));
setInterval(() => {}, 1000);
`;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function waitFor(check: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return check();
}

describe.skipIf(process.platform === "win32")("process trees end with their run (macOS/Linux)", () => {
  let dir: string;
  let pidFile: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "process-tree-"));
    pidFile = join(dir, "bg.pid");
  });

  afterEach(() => {
    if (existsSync(pidFile)) {
      try {
        process.kill(Number(readFileSync(pidFile, "utf8")), "SIGKILL");
      } catch {
        // already gone
      }
    }
    rmSync(dir, { recursive: true, force: true });
  });

  it("Cancel ends what the CLI started, not just the CLI", async () => {
    const handle = runProcess(
      { command: process.execPath, args: ["-e", CLI], extraEnv: { PID_FILE: pidFile }, cwd: dir },
      "prompt",
      new ClaudeStreamParser("default"),
    );
    expect(await waitFor(() => existsSync(pidFile) && readFileSync(pidFile, "utf8").length > 0)).toBe(true);
    const bg = Number(readFileSync(pidFile, "utf8"));
    expect(alive(bg)).toBe(true);

    await handle.cancel();
    expect(await handle.done).toMatchObject({ outcome: "cancelled" });
    expect(await waitFor(() => !alive(bg))).toBe(true);
  }, 20000);

  it("the remote tree kill signals a process and everything under it", async () => {
    // Run here the way it runs on an SSH host: a parent with a child of its own.
    const parent = spawn(
      process.execPath,
      ["-e", `const c=require("node:child_process").spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});require("node:fs").writeFileSync(process.env.PID_FILE,String(c.pid));setInterval(()=>{},1000);`],
      { env: { ...process.env, PID_FILE: pidFile }, stdio: "ignore" },
    );
    expect(await waitFor(() => existsSync(pidFile) && readFileSync(pidFile, "utf8").length > 0)).toBe(true);
    const child = Number(readFileSync(pidFile, "utf8"));

    await scriptOn(null, remoteTreeKillScript(String(parent.pid), "TERM"));
    expect(await waitFor(() => !alive(child))).toBe(true);
    expect(await waitFor(() => parent.exitCode !== null || parent.signalCode !== null)).toBe(true);
  });

  it("refuses anything but a process id", () => {
    expect(() => remoteTreeKillScript("1; rm -rf /", "KILL")).toThrow();
  });
});
