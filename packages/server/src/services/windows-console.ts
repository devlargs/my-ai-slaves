import { execFile, fork } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { childEnv } from "../security/child-env";

/*
 * Windows has no process groups, and the parent-pid links of a script's processes can break while
 * it runs: Git Bash (npm's script-shell on many machines) starts programs through a stub process
 * that exits, so a dev server ends up under a parent that no longer exists and neither taskkill /T
 * nor a parent-pid walk reaches it. Every process a run starts does share the hidden console its
 * cmd.exe got, though, and Windows can list a console's processes (GetConsoleProcessList). node-pty
 * ships a small agent for exactly that; it has to run in its own process (a process can be attached
 * to one console only).
 */

const AGENT = "conpty_console_list_agent.js";
const AGENT_TIMEOUT_MS = 5000;

function agentPath(): string | null {
  // Packaged app: node-pty sits beside the bundled server.
  const beside = join(dirname(fileURLToPath(import.meta.url)), "node-pty", "lib", AGENT);
  if (existsSync(beside)) return beside;
  try {
    return createRequire(import.meta.url).resolve(`node-pty/lib/${AGENT}`);
  } catch {
    return null;
  }
}

/**
 * Every process attached to the console `pid` runs in (Windows only; [] elsewhere or when it can't
 * be read). Returns [] when that console is the app's own, so nothing outside the run is ever listed.
 */
export function consoleProcesses(pid: number): Promise<number[]> {
  const agent = process.platform === "win32" ? agentPath() : null;
  if (!agent) return Promise.resolve([]);
  return new Promise((resolve) => {
    let done = false;
    const finish = (pids: number[]) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(pids.includes(process.pid) ? [] : pids);
    };
    // The packaged server runs on Electron's Node, which the agent needs too.
    const env = childEnv(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {});
    const child = fork(agent, [String(pid)], { env, windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"] });
    const timer = setTimeout(() => {
      child.kill();
      finish([]);
    }, AGENT_TIMEOUT_MS);
    child.on("message", (message: unknown) => {
      const list = (message as { consoleProcessList?: unknown } | null)?.consoleProcessList;
      finish(Array.isArray(list) ? list.filter((p): p is number => Number.isInteger(p) && p > 0 && p !== child.pid) : []);
    });
    child.on("error", () => finish([]));
    child.on("exit", () => finish([]));
  });
}

/** Ends `pid`, everything under it and everything sharing its console, at once; resolves when taskkill is done. */
export async function windowsTreeKill(pid: number): Promise<void> {
  const pids = [...new Set([pid, ...(await consoleProcesses(pid))])];
  await new Promise<void>((resolve) => {
    execFile("taskkill", [...pids.flatMap((p) => ["/PID", String(p)]), "/T", "/F"], { windowsHide: true }, () => resolve());
  });
}
