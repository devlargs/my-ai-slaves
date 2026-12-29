import { execFile } from "node:child_process";
import { scriptOn } from "../remote/machine";
import { childEnv } from "../security/child-env";

/**
 * Which TCP ports a running script listens on: every process under the one the app started (the
 * package manager, the script's shell, the dev server it started, …) is looked up in the system's
 * list of listening sockets. Read-only (`ps` + `lsof`, `ss` as a fallback; `netstat` + PowerShell on
 * Windows), only when the Running Scripts page asks.
 */

export interface ProcessRow {
  pid: number;
  ppid: number;
  /** Process group (macOS/Linux only). */
  pgid?: number;
}

export interface Listener {
  pid: number;
  port: number;
}

/** `ps -A -o pid= -o ppid= [-o pgid=]` (or the PowerShell list: "pid ppid" per line). */
export function parseProcessTable(text: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [pid, ppid, pgid] = line.trim().split(/\s+/).map(Number);
    if (!Number.isInteger(pid) || !Number.isInteger(ppid)) continue;
    rows.push(pgid !== undefined && Number.isInteger(pgid) ? { pid: pid as number, ppid: ppid as number, pgid } : { pid: pid as number, ppid: ppid as number });
  }
  return rows;
}

/** `root` (or each of several) and every process under it, plus (macOS/Linux) anything left in its process group. */
export function processTree(rows: ProcessRow[], root: number | number[], group?: number): Set<number> {
  const children = new Map<number, number[]>();
  for (const r of rows) {
    if (r.pid === r.ppid) continue;
    const list = children.get(r.ppid) ?? [];
    list.push(r.pid);
    children.set(r.ppid, list);
  }
  const seen = new Set<number>();
  const stack = Array.isArray(root) ? [...root] : [root];
  if (group !== undefined) for (const r of rows) if (r.pgid === group) stack.push(r.pid);
  while (stack.length) {
    const pid = stack.pop() as number;
    if (seen.has(pid)) continue;
    seen.add(pid);
    stack.push(...(children.get(pid) ?? []));
  }
  return seen;
}

const portOf = (address: string): number | null => {
  const m = address.match(/:(\d{1,5})$/);
  const port = m ? Number(m[1]) : NaN;
  return port > 0 && port < 65536 ? port : null;
};

/** `lsof -nP -iTCP -sTCP:LISTEN -Fpn`: a `p<pid>` line, then one `n<address>:<port>` line per socket. */
export function parseLsof(text: string): Listener[] {
  const out: Listener[] = [];
  let pid: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("p")) pid = Number(line.slice(1)) || null;
    else if (line.startsWith("n") && pid !== null) {
      const port = portOf(line.slice(1).trim());
      if (port !== null) out.push({ pid, port });
    }
  }
  return out;
}

/** `ss -ltnpH`: `LISTEN 0 511 *:5173 *:* users:(("node",pid=1234,fd=20))`. */
export function parseSs(text: string): Listener[] {
  const out: Listener[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    const local = cols.find((c, i) => i > 0 && portOf(c) !== null && !c.startsWith("users:"));
    const port = local ? portOf(local) : null;
    if (port === null) continue;
    for (const m of line.matchAll(/pid=(\d+)/g)) out.push({ pid: Number(m[1]), port });
  }
  return out;
}

/**
 * `netstat -ano -p TCP` / `netstat -ano` (Windows): `TCP  0.0.0.0:3005  0.0.0.0:0  LISTENING  1234`.
 * A listening socket's remote address ends in `:0` (the state word is translated on some Windows).
 */
export function parseNetstat(text: string): Listener[] {
  const out: Listener[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols[0]?.toUpperCase() !== "TCP" || cols.length < 5) continue;
    if (!/:0$/.test(cols[2] ?? "")) continue;
    const port = portOf(cols[1] ?? "");
    const pid = Number(cols[cols.length - 1]);
    if (port !== null && Number.isInteger(pid) && pid > 0) out.push({ pid, port });
  }
  return out;
}

/** The ports (sorted, each once) the processes in `tree` listen on. */
export function portsOf(listeners: Listener[], tree: Set<number>): number[] {
  return [...new Set(listeners.filter((l) => tree.has(l.pid)).map((l) => l.port))].sort((a, b) => a - b);
}

function exec(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { env: childEnv(), windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      // lsof exits 1 when nothing listens: its (empty) output still counts.
      if (error && !stdout) reject(error);
      else resolve(String(stdout));
    });
  });
}

/** What this computer's processes look like right now: read once, used for every local run. */
export interface LocalSnapshot {
  rows: ProcessRow[];
  listeners: Listener[];
}

export async function localSnapshot(): Promise<LocalSnapshot> {
  if (process.platform === "win32") {
    const [procs, netstat] = await Promise.all([
      exec("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1}' -f $_.ProcessId, $_.ParentProcessId }",
      ]),
      exec("netstat", ["-ano"]),
    ]);
    return { rows: parseProcessTable(procs), listeners: parseNetstat(netstat) };
  }
  const [procs, sockets] = await Promise.all([
    exec("ps", ["-A", "-o", "pid=", "-o", "ppid=", "-o", "pgid="]),
    exec("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"])
      .then(parseLsof)
      .catch(() => exec("ss", ["-ltnpH"]).then(parseSs)),
  ]);
  return { rows: parseProcessTable(procs), listeners: sockets };
}

/**
 * A local run's ports. On macOS/Linux the run is its own process group (it's started detached); on
 * Windows `attached` adds the processes sharing its console, and what runs under them.
 */
export function localPorts(snapshot: LocalSnapshot, pid: number, attached: number[] = []): number[] {
  const group = process.platform === "win32" ? undefined : pid;
  return portsOf(snapshot.listeners, processTree(snapshot.rows, [pid, ...attached], group));
}

const SECTION = "---my-ai-slaves-sockets---";

/** A run on an SSH host: the same lookup, done there (`pid` is the remote wrapper's). */
export async function remotePorts(host: string, pid: string): Promise<number[]> {
  if (!/^\d+$/.test(pid)) return [];
  const script = `ps -A -o pid= -o ppid=; echo ${SECTION}; lsof -nP -iTCP -sTCP:LISTEN -Fpn 2>/dev/null || ss -ltnpH 2>/dev/null; true`;
  const { stdout } = await scriptOn(host, script, 20_000);
  const [procs = "", sockets = ""] = stdout.split(SECTION);
  const listeners = /^p\d+$/m.test(sockets) ? parseLsof(sockets) : parseSs(sockets);
  return portsOf(listeners, processTree(parseProcessTable(procs), Number(pid)));
}
