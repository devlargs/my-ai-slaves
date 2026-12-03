import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClaudeStreamParser } from "../src/providers/claude-code/parse-stream";
import { runProcess } from "../src/providers/spawn";

// A stand-in CLI: prints its final result, starts a background process that inherits its stdout
// (what an agent's `npm run dev &` does), then exits. The CLI is finished; the pipe is not.
const CLI = `
const { spawn } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const grandchild = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: ["ignore", "inherit", "inherit"] });
writeFileSync(process.env.PID_FILE, String(grandchild.pid));
grandchild.unref();
console.log(JSON.stringify({ type: "system", subtype: "init", session_id: "s1", permissionMode: "default" }));
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "all done", session_id: "s1" }));
`;

describe("runProcess: a run ends when the CLI exits, not when a background process lets go of its output", () => {
  let dir: string;
  let pidFile: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "spawn-exit-"));
    pidFile = join(dir, "grandchild.pid");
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

  it("finishes the run while a grandchild still holds stdout open", async () => {
    const handle = runProcess(
      { command: process.execPath, args: ["-e", CLI], extraEnv: { PID_FILE: pidFile }, cwd: dir },
      "prompt",
      new ClaudeStreamParser("default"),
    );
    const timedOut = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 8000));
    const result = await Promise.race([handle.done, timedOut]);
    expect(result).not.toBe("timeout");
    expect(result).toMatchObject({ outcome: "success", resultText: "all done", sessionId: "s1" });
  });
});
