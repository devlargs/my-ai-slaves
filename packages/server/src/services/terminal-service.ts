import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { Repo, TerminalSnapshot } from "@my-ai-slaves/shared";
import { type IPty, spawn } from "node-pty";
import { localInvocation, THIS_MACHINE } from "../remote/machine";
import { childEnv } from "../security/child-env";
import { badRequest } from "./common";

/** The last this many characters of a terminal's output are kept. */
const OUTPUT_CAP = 256 * 1024;
/** New output is sent at most this often. */
const FLUSH_MS = 16;
/** Past this much unsent output the program is paused until the next send, so nothing is dropped. */
const PAUSE_AT = 64 * 1024;
/** After the hang-up, how long a shell gets before it is killed, and how long End waits in all. */
const KILL_AFTER_MS = 2000;
const GIVE_UP_AFTER_MS = 4000;

export interface TerminalSize {
  cols: number;
  rows: number;
}

export interface TerminalListener {
  /** A new shell started: views of the repo's terminal begin again from this (empty) state. */
  terminalStarted(repoId: string, terminal: TerminalSnapshot): void;
  terminalOutput(repoId: string, chunk: string): void;
  terminalEnded(repoId: string, exitCode: number | null): void;
}

interface Terminal {
  pty: IPty;
  running: boolean;
  /** End was asked for: how the shell reacts to it (an exit code) says nothing. */
  stopping: boolean;
  exitCode: number | null;
  output: string;
  pending: string;
  paused: boolean;
  flushTimer: ReturnType<typeof setTimeout> | null;
  exited: Promise<void>;
}

/** The interactive shell of this computer: the login shell on macOS, Windows PowerShell on Windows. */
export function localShell(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): { command: string; args: string[] } {
  if (platform === "win32") {
    const root = env.SystemRoot || env.windir || "C:\\Windows";
    return { command: join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), args: ["-NoLogo"] };
  }
  return { command: env.SHELL || "/bin/zsh", args: ["-l"] };
}

/** One interactive shell per repo, in the repo's folder on this computer or on its SSH host. Kept in memory only. */
export class TerminalService {
  private readonly terminals = new Map<string, Terminal>();

  constructor(private readonly listener: TerminalListener) {}

  /** The repo's terminal as it is now, everything sent so far included (null = never started). */
  snapshot(repoId: string): TerminalSnapshot | null {
    const t = this.terminals.get(repoId);
    if (!t) return null;
    this.flush(repoId, t); // so what a new view gets next only ever follows this
    return { running: t.running, exitCode: t.exitCode, output: t.output };
  }

  /** Starts the repo's shell; one already running is kept and only takes the new size. */
  async start(repo: Repo, size: TerminalSize): Promise<void> {
    if (!repo.host) {
      // node-pty reports a missing folder only as an exit code (macOS) or an error number (Windows).
      const isFolder = await stat(repo.path).then((s) => s.isDirectory(), () => false);
      if (!isFolder) throw badRequest(`The repo's folder wasn't found on ${THIS_MACHINE}: ${repo.path}`);
    }
    if (this.terminals.get(repo.id)?.running) return this.resize(repo.id, size.cols, size.rows);

    const launch = repo.host
      ? localInvocation(
          repo.host,
          { command: "sh", args: ["-c", 'exec "$SHELL" -l'], cwd: repo.path },
          { tty: true },
        )
      : localShell();
    let pty: IPty;
    try {
      pty = spawn(launch.command, launch.args, {
        name: "xterm-256color",
        cols: size.cols,
        rows: size.rows,
        cwd: repo.host ? undefined : repo.path,
        env: childEnv({ COLORTERM: "truecolor" }),
      });
    } catch (error) {
      throw badRequest(`Could not start the terminal (${launch.command}): ${(error as Error).message}`);
    }

    const t: Terminal = {
      pty,
      running: true,
      stopping: false,
      exitCode: null,
      output: "",
      pending: "",
      paused: false,
      flushTimer: null,
      exited: Promise.resolve(),
    };
    this.terminals.set(repo.id, t);
    pty.onData((data) => {
      t.pending += data;
      if (!t.paused && t.pending.length > PAUSE_AT) {
        t.paused = true;
        pty.pause();
      }
      t.flushTimer ??= setTimeout(() => this.flush(repo.id, t), FLUSH_MS);
    });
    t.exited = new Promise((resolve) => {
      pty.onExit(({ exitCode }) => {
        this.flush(repo.id, t);
        t.running = false;
        t.exitCode = t.stopping ? null : exitCode;
        if (this.terminals.get(repo.id) === t) this.listener.terminalEnded(repo.id, t.exitCode);
        resolve();
      });
    });
    this.listener.terminalStarted(repo.id, { running: true, exitCode: null, output: "" });
  }

  write(repoId: string, data: string): void {
    const t = this.terminals.get(repoId);
    if (t?.running) t.pty.write(data);
  }

  resize(repoId: string, cols: number, rows: number): void {
    const t = this.terminals.get(repoId);
    if (!t?.running || (t.pty.cols === cols && t.pty.rows === rows)) return;
    try {
      t.pty.resize(cols, rows);
    } catch {
      // It ended just now.
    }
  }

  /** Ends the repo's shell and what runs in it; answers once it has. */
  async stop(repoId: string): Promise<void> {
    const t = this.terminals.get(repoId);
    if (!t?.running) return;
    t.stopping = true;
    this.kill(t);
    const kill = setTimeout(() => this.kill(t, "SIGKILL"), KILL_AFTER_MS);
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([t.exited, new Promise<void>((resolve) => (giveUp = setTimeout(resolve, GIVE_UP_AFTER_MS)))]);
    clearTimeout(kill);
    clearTimeout(giveUp);
  }

  /** The repo is removed: end its terminal and forget its output. */
  async forget(repoId: string): Promise<void> {
    await this.stop(repoId);
    this.terminals.delete(repoId);
  }

  /** Server shutdown. */
  async stopAll(): Promise<void> {
    await Promise.all([...this.terminals.keys()].map((id) => this.stop(id)));
  }

  private kill(t: Terminal, signal?: "SIGKILL"): void {
    if (!t.running) return;
    try {
      // The default is a hang-up; Windows takes no signal: closing the console ends everything in it.
      t.pty.kill(process.platform === "win32" ? undefined : signal);
    } catch {
      // already gone
    }
  }

  private flush(repoId: string, t: Terminal): void {
    if (t.flushTimer) clearTimeout(t.flushTimer);
    t.flushTimer = null;
    if (t.pending) {
      const chunk = t.pending;
      t.pending = "";
      t.output = (t.output + chunk).slice(-OUTPUT_CAP);
      if (this.terminals.get(repoId) === t) this.listener.terminalOutput(repoId, chunk);
    }
    if (t.paused) {
      t.paused = false;
      if (t.running) t.pty.resume();
    }
  }
}
