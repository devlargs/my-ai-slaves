import { EventEmitter } from "node:events";
import { chmod, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Repo, ServerMessage } from "@my-ai-slaves/shared";
import { afterEach, describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { localShell, TerminalService } from "../src/services/terminal-service";
import { type HubSources, WsHub } from "../src/ws/hub";
import { tempDir } from "./helpers";

const FAKE_SSH = join(resolve(fileURLToPath(new URL("./fixtures", import.meta.url))), "fake-ssh.mjs");
const SIZE = { cols: 200, rows: 30 };
const repo = (path: string, host: string | null = null) => ({ id: "demo", name: "demo", path, host }) as unknown as Repo;

async function until(check: () => boolean, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const services: TerminalService[] = [];
const savedShell = process.env.SHELL;
afterEach(async () => {
  for (const s of services.splice(0)) await s.stopAll();
  if (savedShell === undefined) delete process.env.SHELL;
  else process.env.SHELL = savedShell;
  delete process.env.SLAVES_SSH_BIN;
});

function service() {
  // Not the developer's own shell and its startup files.
  if (process.platform !== "win32") process.env.SHELL = "/bin/sh";
  const seen = { out: "", started: 0, ended: [] as (number | null)[] };
  const terminals = new TerminalService({
    terminalStarted: () => seen.started++,
    terminalOutput: (_id, chunk) => {
      seen.out += chunk;
    },
    terminalEnded: (_id, code) => seen.ended.push(code),
  });
  services.push(terminals);
  return { terminals, seen };
}

describe("repo terminal", () => {
  it("picks the shell of each platform", () => {
    expect(localShell("darwin", { SHELL: "/bin/bash" })).toEqual({ command: "/bin/bash", args: ["-l"] });
    expect(localShell("darwin", {})).toEqual({ command: "/bin/zsh", args: ["-l"] });
    const windows = localShell("win32", { SystemRoot: "D:\\Win" });
    expect(windows.command).toMatch(/^D:\\Win.*powershell\.exe$/);
  });

  it("runs what is typed in the repo's folder, keeps the output, and starts again after exit", async () => {
    const dir = await realpath(await tempDir());
    const { terminals, seen } = service();
    expect(terminals.snapshot("demo")).toBeNull();
    await terminals.start(repo(dir), SIZE);
    await terminals.start(repo(dir), { cols: 120, rows: 20 }); // open in a second window: the same shell
    expect(seen.started).toBe(1);
    terminals.write("demo", "pwd\r");
    await until(() => seen.out.includes(basename(dir)));
    expect(terminals.snapshot("demo")).toMatchObject({ running: true, exitCode: null, output: seen.out });

    terminals.write("demo", "exit 3\r");
    await until(() => seen.ended.length === 1);
    expect(seen.ended).toEqual([3]);
    expect(terminals.snapshot("demo")).toMatchObject({ running: false, exitCode: 3 });
    terminals.write("demo", "ignored\r");

    await terminals.start(repo(dir), SIZE);
    expect(seen.started).toBe(2);
    expect(terminals.snapshot("demo")?.running).toBe(true);
  }, 40_000);

  it("refuses a folder that isn't there", async () => {
    const { terminals, seen } = service();
    await expect(terminals.start(repo(join(await tempDir(), "gone")), SIZE)).rejects.toThrow(/wasn't found/);
    expect(seen.started).toBe(0);
  });

  it.skipIf(process.platform === "win32")("delivers all of a fast program's output, in order", async () => {
    const dir = await tempDir();
    const { terminals, seen } = service();
    await terminals.start(repo(dir), SIZE);
    terminals.write("demo", "seq 1 200000; echo do''ne\r");
    await until(() => seen.out.includes("done"));
    // macOS's terminal driver now and then repeats the \r when its buffer is full.
    const numbers = seen.out.split(/\r*\n/).filter((l) => /^\d+$/.test(l));
    expect(numbers.length).toBe(200_000);
    expect(numbers.at(-1)).toBe("200000");
    expect(terminals.snapshot("demo")?.output.length).toBe(256 * 1024);
  }, 40_000);

  it.skipIf(process.platform === "win32")("End also ends the command running in it", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "serve.js"), 'require("node:fs").writeFileSync("pid", String(process.pid)); setInterval(() => {}, 1000);');
    const { terminals, seen } = service();
    await terminals.start(repo(dir), SIZE);
    terminals.write("demo", `'${process.execPath}' serve.js\r`);
    let pid = 0;
    while (!pid) {
      await new Promise((r) => setTimeout(r, 50));
      pid = Number(await readFile(join(dir, "pid"), "utf8").catch(() => "0"));
    }
    await terminals.stop("demo");
    expect(seen.ended).toEqual([null]);
    await until(() => !alive(pid), 5000);
  }, 40_000);

  it.skipIf(process.platform === "win32")("opens the shell of a repo on an SSH host in its path there", async () => {
    await chmod(FAKE_SSH, 0o755);
    const { terminals, seen } = service();
    process.env.SLAVES_SSH_BIN = FAKE_SSH;
    const dir = await realpath(await tempDir());
    await terminals.start(repo(dir, "devbox"), SIZE);
    terminals.write("demo", "pwd\r");
    await until(() => seen.out.includes(dir));
  }, 40_000);

  it("takes keys only from a view that follows the terminal, and none while another computer is active", async () => {
    const typed: string[] = [];
    const sizes: number[][] = [];
    let locked = false;
    const hub = new WsHub();
    hub.setSources({
      repoShown: async (id: string) => id !== "secret",
      locked: () => locked,
      terminals: {
        snapshot: () => ({ running: true, exitCode: null, output: "hi" }),
        write: (id: string, data: string) => typed.push(`${id}:${data}`),
        resize: (_id: string, cols: number, rows: number) => sizes.push([cols, rows]),
      },
    } as unknown as HubSources);
    const sent: ServerMessage[] = [];
    const socket = Object.assign(new EventEmitter(), { OPEN: 1, readyState: 1, send: (d: string) => sent.push(JSON.parse(d)) });
    hub.handle(socket as unknown as WebSocket);
    const send = (msg: object) => socket.emit("message", Buffer.from(JSON.stringify(msg)));

    send({ type: "terminal.input", repoId: "demo", data: "early" });
    send({ type: "subscribe", topic: "repo-terminal", repoId: "demo" });
    send({ type: "subscribe", topic: "repo-terminal", repoId: "secret" });
    await until(() => sent.length > 0);
    await new Promise((r) => setTimeout(r, 20));
    expect(sent).toEqual([{ type: "terminal.replay", repoId: "demo", terminal: { running: true, exitCode: null, output: "hi" } }]);

    send({ type: "terminal.input", repoId: "secret", data: "x" });
    send({ type: "terminal.input", repoId: "demo", data: "ls\r" });
    send({ type: "terminal.resize", repoId: "demo", cols: 90, rows: 20 });
    send({ type: "terminal.resize", repoId: "demo", cols: -1, rows: 1e9 });
    locked = true;
    send({ type: "terminal.input", repoId: "demo", data: "locked" });
    locked = false;
    send({ type: "unsubscribe", topic: "repo-terminal", repoId: "demo" });
    send({ type: "terminal.input", repoId: "demo", data: "late" });
    expect(typed).toEqual(["demo:ls\r"]);
    expect(sizes).toEqual([[90, 20]]);
  });
});
