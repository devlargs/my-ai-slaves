import type {
  AccountView,
  ClientMessage,
  CloudStatus,
  LoginState,
  QueuedTaskStatus,
  RawLine,
  ScriptRun,
  ScriptRunInfo,
  ServerMessage,
  StreamEvent,
  TaskView,
  TerminalSnapshot,
} from "@my-ai-slaves/shared";
import { TerminalStartRequest } from "@my-ai-slaves/shared";
import type { WebSocket } from "ws";
import type { Broadcaster } from "../services/common";
import type { ScriptListener } from "../services/script-service";
import type { TerminalListener, TerminalService } from "../services/terminal-service";

interface Client {
  socket: WebSocket;
  queue: boolean;
  accounts: boolean;
  /** Cloud sync's status (the sidebar's sync state). */
  cloud: boolean;
  tasks: Set<string>;
  /** Tasks whose raw CLI lines this client is showing. */
  rawTasks: Set<string>;
  /** Repos whose Scripts panel this client is showing. */
  scriptRepos: Set<string>;
  /** Repos whose terminal this client is showing. */
  terminalRepos: Set<string>;
  /** Repos whose commit graph this client is showing, each with what stops watching it. */
  gitRepos: Map<string, () => void>;
  /** Whether a script starting or ending anywhere is sent (the Running Scripts page, the sidebar's count). */
  scripts: boolean;
  /** Whether its window is the active one (it says so; false until it does). */
  active: boolean;
}

interface TaskReplay {
  events: StreamEvent[];
  raw: RawLine[];
  /** Set while the CLI runs: when it last wrote anything (epoch ms). */
  lastOutputAt?: number;
}

export interface HubSources {
  listQueue(): Promise<TaskView[]>;
  /** Whether the whole queue is paused. */
  queuePaused?(): Promise<boolean>;
  listAccounts(): Promise<AccountView[]>;
  /** A task's live output when its view opens (rebuilt from the activity log once the run's buffer is gone). */
  replay(taskId: string): TaskReplay | Promise<TaskReplay>;
  scriptRuns(repoId: string): ScriptRun[];
  /** False for a task on a hidden repo (Settings → Security): its output is never sent. */
  taskShown?(taskId: string): Promise<boolean>;
  /** False for a hidden repo: its script runs are never sent. */
  repoShown?(repoId: string): Promise<boolean>;
  /** The repos' terminals: their output so far, and where keys and sizes go. */
  terminals?: Pick<TerminalService, "snapshot" | "write" | "resize">;
  /** True while another computer is the active one: nothing typed reaches a terminal. */
  locked?(): boolean;
  /** Watches a repo's git folder until the returned function is called (see RepoWatcher). */
  watchRepo?(repoId: string): Promise<() => void>;
  /** Cloud sync's status, sent when a client subscribes to `cloud`. */
  cloudStatus?(): Promise<CloudStatus>;
}

/** One WebSocket per browser tab: queue/account lists, login progress, task streams. */
export class WsHub implements Broadcaster, ScriptListener, TerminalListener {
  private readonly clients = new Set<Client>();
  private sources: HubSources | null = null;
  private readonly windowListeners: ((active: boolean) => void)[] = [];
  private readonly focusListeners: (() => void)[] = [];
  private anyActive = false;
  /** Bumped by every visibility re-check, so a subscribe that was checking meanwhile checks again. */
  private visibilityEpoch = 0;

  /** Called every time a window becomes the active one (also when another one already was). */
  onWindowFocus(listener: () => void): void {
    this.focusListeners.push(listener);
  }

  /** Called when "some window of the app is the active one" changes. */
  onWindowActive(listener: (active: boolean) => void): void {
    this.windowListeners.push(listener);
  }

  private updateActive(): void {
    const active = [...this.clients].some((c) => c.active);
    if (active === this.anyActive) return;
    this.anyActive = active;
    for (const listener of this.windowListeners) listener(active);
  }

  setSources(sources: HubSources): void {
    this.sources = sources;
  }

  private send(client: Client, message: ServerMessage): void {
    if (client.socket.readyState === client.socket.OPEN) client.socket.send(JSON.stringify(message));
  }

  /** Serialised once (not once per client), and not at all when nobody is listening. */
  private broadcast(filter: (c: Client) => boolean, message: ServerMessage): void {
    let json: string | null = null;
    for (const c of this.clients) {
      if (!filter(c) || c.socket.readyState !== c.socket.OPEN) continue;
      json ??= JSON.stringify(message);
      c.socket.send(json);
    }
  }

  handle(socket: WebSocket): void {
    const client: Client = { socket, queue: false, accounts: false, cloud: false, tasks: new Set(), rawTasks: new Set(), scriptRepos: new Set(), terminalRepos: new Set(), gitRepos: new Map(), scripts: false, active: false };
    this.clients.add(client);
    socket.on("message", (data) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(data)) as ClientMessage;
      } catch {
        return;
      }
      void this.onMessage(client, msg).catch((error) => console.error(`[ws] ${(error as Error).message}`));
    });
    socket.on("close", () => {
      this.clients.delete(client);
      for (const stop of client.gitRepos.values()) stop();
      client.gitRepos.clear();
      this.updateActive();
    });
  }

  private async onMessage(client: Client, msg: ClientMessage): Promise<void> {
    if (msg.type === "window") {
      const wasActive = client.active;
      client.active = msg.active === true;
      this.updateActive();
      if (client.active && !wasActive) for (const listener of this.focusListeners) listener();
      return;
    }
    const sources = this.sources;
    if (!sources) return;
    if (msg.type === "terminal.input" || msg.type === "terminal.resize") {
      // Handled without waiting for anything, so keys arrive in the order they were typed.
      if (!client.terminalRepos.has(msg.repoId) || sources.locked?.()) return;
      if (msg.type === "terminal.input") {
        if (typeof msg.data === "string") sources.terminals?.write(msg.repoId, msg.data);
        return;
      }
      const size = TerminalStartRequest.safeParse(msg);
      if (size.success) sources.terminals?.resize(msg.repoId, size.data.cols, size.data.rows);
      return;
    }
    if (msg.topic === "repo-terminal") {
      if (msg.type === "unsubscribe") {
        client.terminalRepos.delete(msg.repoId);
        return;
      }
      if (!(await this.shownNow(() => (sources.repoShown ? sources.repoShown(msg.repoId) : true)))) return;
      const terminal = sources.terminals?.snapshot(msg.repoId) ?? null;
      client.terminalRepos.add(msg.repoId);
      this.send(client, { type: "terminal.replay", repoId: msg.repoId, terminal });
      return;
    }
    if (msg.type === "unsubscribe" && msg.topic === "repo-scripts") {
      client.scriptRepos.delete(msg.repoId);
      return;
    }
    if (msg.topic === "repo-git") {
      const had = client.gitRepos.get(msg.repoId);
      if (msg.type === "unsubscribe") {
        had?.();
        client.gitRepos.delete(msg.repoId);
        return;
      }
      if (had || !sources.watchRepo) return;
      if (!(await this.shownNow(() => (sources.repoShown ? sources.repoShown(msg.repoId) : true)))) return;
      const stop = await sources.watchRepo(msg.repoId);
      // Closed, unsubscribed or subscribed twice while the watch was starting: keep only one, and only if still wanted.
      if (!this.clients.has(client) || client.gitRepos.has(msg.repoId)) return stop();
      client.gitRepos.set(msg.repoId, stop);
      return;
    }
    if (msg.topic === "scripts") {
      client.scripts = msg.type === "subscribe";
      return;
    }
    if (msg.type === "subscribe" && msg.topic === "repo-scripts") {
      if (!(await this.shownNow(() => (sources.repoShown ? sources.repoShown(msg.repoId) : true)))) return;
      client.scriptRepos.add(msg.repoId);
      this.send(client, { type: "scripts.replay", repoId: msg.repoId, runs: sources.scriptRuns(msg.repoId) });
      return;
    }
    if (msg.type === "unsubscribe") {
      // Closing a task's view also ends its raw lines.
      if (msg.topic === "task") client.tasks.delete(msg.taskId);
      client.rawTasks.delete(msg.taskId);
      return;
    }
    if (msg.topic === "queue") {
      client.queue = true;
      const paused = sources.queuePaused ? await sources.queuePaused() : undefined;
      this.send(client, { type: "queue.updated", tasks: await sources.listQueue(), ...(paused !== undefined ? { paused } : {}) });
    } else if (msg.topic === "accounts") {
      client.accounts = true;
      this.send(client, { type: "accounts.updated", accounts: await sources.listAccounts() });
    } else if (msg.topic === "cloud") {
      client.cloud = true;
      if (sources.cloudStatus) this.send(client, { type: "cloud.status", status: await sources.cloudStatus() });
    } else if (
      (msg.topic === "task" || msg.topic === "task-raw") &&
      !(await this.shownNow(() => (sources.taskShown ? sources.taskShown(msg.taskId) : true)))
    ) {
      // A hidden repo's task: refused, as if it didn't exist.
    } else if (msg.topic === "task") {
      client.tasks.add(msg.taskId);
      const { events, lastOutputAt } = await sources.replay(msg.taskId);
      this.send(client, { type: "task.replay", taskId: msg.taskId, events, ...(lastOutputAt !== undefined ? { lastOutputAt } : {}) });
    } else if (msg.topic === "task-raw") {
      client.rawTasks.add(msg.taskId);
      this.send(client, { type: "task.raw-replay", taskId: msg.taskId, raw: (await sources.replay(msg.taskId)).raw });
    }
  }

  /** A visibility check whose answer still holds: asked again if a re-check ran while it was waiting. */
  private async shownNow(check: () => boolean | Promise<boolean>): Promise<boolean> {
    for (;;) {
      const epoch = this.visibilityEpoch;
      const shown = await check();
      if (epoch === this.visibilityEpoch) return shown;
    }
  }

  /**
   * A repo or subscription was hidden or shown (Settings → Security, or a synced change): views already
   * open on a now hidden repo's task or scripts are closed (`task.closed` / `scripts.closed`), so nothing
   * more of theirs is sent. Subscribing checks on its own, so this only ever removes.
   */
  async recheckVisibility(): Promise<void> {
    this.visibilityEpoch++;
    const sources = this.sources;
    if (!sources) return;
    const taskIds = new Set<string>();
    const repoIds = new Set<string>();
    for (const c of this.clients) {
      for (const id of c.tasks) taskIds.add(id);
      for (const id of c.rawTasks) taskIds.add(id);
      for (const id of c.scriptRepos) repoIds.add(id);
      for (const id of c.terminalRepos) repoIds.add(id);
      for (const id of c.gitRepos.keys()) repoIds.add(id);
    }
    const hiddenTasks = new Set<string>();
    const hiddenRepos = new Set<string>();
    await Promise.all([
      ...[...taskIds].map(async (id) => {
        if (sources.taskShown && !(await sources.taskShown(id))) hiddenTasks.add(id);
      }),
      ...[...repoIds].map(async (id) => {
        if (sources.repoShown && !(await sources.repoShown(id))) hiddenRepos.add(id);
      }),
    ]);
    for (const c of this.clients) {
      for (const id of hiddenTasks) {
        const had = c.tasks.delete(id);
        if (c.rawTasks.delete(id) || had) this.send(c, { type: "task.closed", taskId: id });
      }
      for (const id of hiddenRepos) {
        const stop = c.gitRepos.get(id);
        if (stop) {
          stop();
          c.gitRepos.delete(id);
          this.send(c, { type: "repo.closed", repoId: id });
        }
        if (c.terminalRepos.delete(id)) this.send(c, { type: "terminal.closed", repoId: id });
        if (!c.scriptRepos.delete(id)) continue;
        this.send(c, { type: "scripts.closed", repoId: id });
      }
    }
    // The Running Scripts page and the sidebar's count fetch the list again (with or without the repo).
    this.broadcast((c) => c.scripts, { type: "scripts.changed" });
  }

  // ── Broadcaster ──────────────────────────────────────────────────────────
  queueUpdated(tasks: TaskView[], paused?: boolean): void {
    this.broadcast((c) => c.queue, { type: "queue.updated", tasks, ...(paused !== undefined ? { paused } : {}) });
  }
  accountsUpdated(accounts: AccountView[]): void {
    this.broadcast((c) => c.accounts, { type: "accounts.updated", accounts });
  }
  cloudStatus(status: CloudStatus): void {
    this.broadcast((c) => c.cloud, { type: "cloud.status", status });
  }
  loginUpdated(login: LoginState): void {
    this.broadcast((c) => c.accounts, { type: "login.updated", login });
  }
  taskEvent(taskId: string, event: StreamEvent): void {
    this.broadcast((c) => c.tasks.has(taskId), { type: "task.event", taskId, event });
  }
  taskRaw(taskId: string, raw: RawLine): void {
    // Only to views showing raw output: with none open (the usual case) this costs nothing.
    this.broadcast((c) => c.rawTasks.has(taskId), { type: "task.raw", taskId, raw });
  }
  taskPulse(taskId: string, at: number): void {
    this.broadcast((c) => c.tasks.has(taskId), { type: "task.pulse", taskId, at });
  }
  taskStatus(taskId: string, status: QueuedTaskStatus | "done" | "failed", detail: string | null): void {
    this.broadcast((c) => c.queue || c.tasks.has(taskId), { type: "task.status", taskId, status, detail });
  }
  scriptUpdated(repoId: string, run: ScriptRunInfo): void {
    this.broadcast((c) => c.scriptRepos.has(repoId), { type: "script.updated", repoId, run });
    this.broadcast((c) => c.scripts, { type: "scripts.changed" });
  }
  scriptOutput(repoId: string, runId: string, chunk: string): void {
    this.broadcast((c) => c.scriptRepos.has(repoId), { type: "script.output", repoId, runId, chunk });
  }
  terminalStarted(repoId: string, terminal: TerminalSnapshot): void {
    this.broadcast((c) => c.terminalRepos.has(repoId), { type: "terminal.replay", repoId, terminal });
  }
  terminalOutput(repoId: string, chunk: string): void {
    this.broadcast((c) => c.terminalRepos.has(repoId), { type: "terminal.output", repoId, chunk });
  }
  terminalEnded(repoId: string, exitCode: number | null): void {
    this.broadcast((c) => c.terminalRepos.has(repoId), { type: "terminal.ended", repoId, exitCode });
  }
  /** A watched repo's git data changed (RepoWatcher, already debounced). */
  repoChanged(repoId: string): void {
    this.broadcast((c) => c.gitRepos.has(repoId), { type: "repo.changed", repoId });
  }
  notify(taskId: string, title: string, body: string): void {
    this.broadcast((c) => c.queue, { type: "notify", taskId, title, body });
  }
}
