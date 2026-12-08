import type {
  AccountView,
  Attachment,
  BackgroundActivity,
  BackgroundTaskEnd,
  BackgroundTaskType,
  ClientMessage,
  CloudStatus,
  RawLine,
  ServerMessage,
  StreamEvent,
  TaskView,
} from "@my-ai-slaves/shared";
import { startTransition, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { forgetDraft, replyDraft } from "@/pages/queue/drafts";
import { isWindowActive, onWindowActive } from "./window-active";

// ── Live task output model ──────────────────────────────────────────────────

export type LiveItem =
  | { type: "init"; model: string; permissionMode: string; sessionId: string }
  | { type: "message"; text: string }
  | {
      type: "tool";
      callId: string;
      tool: string;
      summary: string;
      ok: boolean | null;
      result: string | null;
      /** The whole input / result, for the full view (only when longer than the one-line previews). */
      detail?: string;
      output?: string;
    }
  | { type: "file-edit"; path: string }
  | { type: "warning"; text: string }
  | {
      type: "user";
      text: string;
      reply: boolean;
      attachments: Attachment[];
      prompts: string[];
      skills?: string[];
      /** When its run started and ended (epoch ms): the prompt's timer. */
      at?: number;
      endedAt?: number;
    };

/** A background task's messages and tool calls kept for its view (the newest). */
export const BACKGROUND_ITEMS_CAP = 300;

/** Something the CLI runs in the background (a subagent, a command), as its list row and view show it. */
export interface BackgroundTask {
  id: string;
  description: string;
  kind: BackgroundTaskType;
  status: "running" | BackgroundTaskEnd;
  /** When this page learnt it started / ended (epoch ms): a replay's times are when it was applied. */
  startedAt: number;
  endedAt?: number;
  /** The CLI's latest progress report, and when it came (epoch ms). */
  progress?: { lastTool?: string; summary?: string; tokens: number; toolUses: number; durationMs: number; at: number };
  /** What it reported when it ended. */
  summary?: string;
  /** Its own messages and tool calls (the newest BACKGROUND_ITEMS_CAP). */
  items: LiveItem[];
  /** How many older ones the cap dropped. */
  dropped: number;
}

/** How long a background task ran, or has run so far (ms): the CLI's own count when it gave one. */
export function backgroundElapsed(task: BackgroundTask, now: number): number {
  const end = task.endedAt ?? now;
  if (task.progress) return task.progress.durationMs + Math.max(0, end - task.progress.at);
  return Math.max(0, end - task.startedAt);
}

export interface LiveState {
  items: LiveItem[];
  /** Assistant text currently being generated (text-delta). */
  streaming: string;
  /** The CLI's raw lines: only filled while the task's "Raw output" view is open. */
  raw: RawLine[];
  /**
   * The sequence number of `raw[0]`: how many lines the cap has dropped before it. Line `raw[i]` is
   * line `rawStart + i` for as long as it's kept, so rows can be keyed by it and survive the cap.
   */
  rawStart: number;
  lastStatus: { status: string; detail: string | null } | null;
  /** While the CLI runs: when it last wrote anything (epoch ms), so a run that went quiet shows it. */
  lastOutputAt: number | null;
  /**
   * What the CLI runs, or ran, in the background (subagents, commands) since this prompt started: it
   * doesn't end before they do. Ended ones stay (with how they ended) until the next prompt.
   */
  background: BackgroundTask[];
  /** The CLI is compacting the conversation (minutes, with nothing else to show). */
  compacting: boolean;
  /** The agent's turn is over and nothing came after it: whatever keeps the CLI running, it isn't the agent. */
  turnEnded: boolean;
  /** The task's repo was hidden while this view was open: the server sends nothing more for it. */
  closed?: boolean;
}

export const RAW_CAP = 5000;
export const emptyLive = (): LiveState => ({ items: [], streaming: "", raw: [], rawStart: 0, lastStatus: null, lastOutputAt: null, background: [], compacting: false, turnEnded: false });

/** Appends raw lines, keeping the last RAW_CAP; lines that stay keep their sequence numbers. */
export function appendRaw(live: LiveState, adds: RawLine[]): void {
  const all = live.raw.concat(adds);
  const dropped = Math.max(0, all.length - RAW_CAP);
  live.raw = dropped > 0 ? all.slice(dropped) : all;
  live.rawStart += dropped;
}

/** Replaces the raw lines with a replay (the last RAW_CAP of them), numbered after the ones it replaces. */
export function replaceRaw(live: LiveState, raw: RawLine[]): void {
  const dropped = Math.max(0, raw.length - RAW_CAP);
  live.rawStart += live.raw.length + dropped;
  live.raw = dropped > 0 ? raw.slice(dropped) : raw;
}

/** Applies a message or tool call to a list of rows (a tool's end replaces its start's row). */
function applyActivity(items: LiveItem[], event: BackgroundActivity): void {
  switch (event.kind) {
    case "message":
      items.push({ type: "message", text: event.text });
      break;
    case "tool-start":
      items.push({
        type: "tool",
        callId: event.callId,
        tool: event.tool,
        summary: event.summary,
        ok: null,
        result: null,
        ...(event.detail ? { detail: event.detail } : {}),
      });
      break;
    case "tool-end": {
      const index = items.findLastIndex((i) => i.type === "tool" && i.callId === event.callId);
      const item = items[index];
      if (item && item.type === "tool") {
        items[index] = { ...item, ok: event.ok, result: event.summary || null, ...(event.output ? { output: event.output } : {}) };
      }
      break;
    }
  }
}

/** Replaces background task `id` with `change(it)` (never changed in place: drafts share it with the shown state). */
function updateBackground(live: LiveState, id: string, change: (task: BackgroundTask) => BackgroundTask): void {
  const index = live.background.findIndex((b) => b.id === id);
  const task = live.background[index];
  if (!task) return;
  const next = live.background.slice();
  next[index] = change(task);
  live.background = next;
}

/**
 * Applies one event to a task's live state in place. Callers pass a draft whose `items` array is
 * already their own copy (one copy per flush, not one per event: a replay can hold thousands of events).
 */
export function applyEvent(live: LiveState, event: StreamEvent): void {
  const items = live.items;
  const flushStreaming = () => {
    if (live.streaming.trim()) items.push({ type: "message", text: live.streaming });
    live.streaming = "";
  };
  // Anything the agent does after its turn ended starts a new one (a background task's result came in).
  if (event.kind === "text-delta" || event.kind === "message" || event.kind === "tool-start" || event.kind === "user") {
    live.turnEnded = false;
  }
  switch (event.kind) {
    case "text-delta":
      live.streaming += event.text;
      break;
    case "message":
      live.streaming = "";
      items.push({ type: "message", text: event.text });
      break;
    case "tool-start":
      flushStreaming();
      applyActivity(items, event);
      break;
    case "tool-end":
      applyActivity(items, event);
      break;
    case "file-edit":
      items.push({ type: "file-edit", path: event.path });
      break;
    case "warning":
      items.push({ type: "warning", text: event.text });
      break;
    case "background": {
      const now = Date.now();
      if (event.done) {
        // It left the CLI's background list with no word on how it ended: it's done.
        updateBackground(live, event.id, (task) => ({
          ...task,
          status: event.status ?? (task.status === "running" ? "completed" : task.status),
          endedAt: task.endedAt ?? now,
          ...(event.summary ? { summary: event.summary } : {}),
        }));
      } else if (live.background.some((b) => b.id === event.id)) {
        updateBackground(live, event.id, (task) => ({ ...task, description: event.description, status: "running", endedAt: undefined }));
      } else {
        live.background = [
          ...live.background,
          { id: event.id, description: event.description, kind: event.taskType ?? "other", status: "running", startedAt: now, items: [], dropped: 0 },
        ];
      }
      break;
    }
    case "background-progress": {
      const { kind: _kind, id, ...report } = event;
      updateBackground(live, id, (task) => ({ ...task, progress: { ...report, at: Date.now() } }));
      break;
    }
    case "background-activity":
      updateBackground(live, event.id, (task) => {
        const next = task.items.slice();
        applyActivity(next, event.event);
        const over = Math.max(0, next.length - BACKGROUND_ITEMS_CAP);
        return { ...task, items: over > 0 ? next.slice(over) : next, dropped: task.dropped + over };
      });
      break;
    case "compacting":
      live.compacting = event.on;
      break;
    case "turn-end":
      flushStreaming();
      live.turnEnded = true;
      live.compacting = false;
      break;
    case "user":
      flushStreaming();
      items.push({
        type: "user",
        text: event.text,
        reply: event.reply,
        attachments: event.attachments,
        prompts: event.prompts,
        skills: event.skills,
        ...(event.at ? { at: Date.parse(event.at) } : {}),
      });
      // Its run just started: the CLI's silence is counted from here.
      if (event.at) live.lastOutputAt = Date.parse(event.at);
      // The previous run's background tasks are over and done with.
      live.background = [];
      break;
    case "run-end": {
      flushStreaming();
      live.lastOutputAt = null;
      // The CLI has ended: nothing it started runs any more (what still did was stopped with it).
      if (live.background.some((b) => b.status === "running")) {
        const now = Date.now();
        live.background = live.background.map((b) => (b.status === "running" ? { ...b, status: "stopped", endedAt: b.endedAt ?? now } : b));
      }
      live.compacting = false;
      live.turnEnded = false;
      const index = items.findLastIndex((i) => i.type === "user");
      const item = items[index];
      if (item?.type === "user" && item.endedAt === undefined) items[index] = { ...item, endedAt: Date.parse(event.at) };
      break;
    }
    case "init":
      items.push({ type: "init", model: event.model, permissionMode: event.permissionMode, sessionId: event.sessionId });
      break;
  }
}

// ── Global store ────────────────────────────────────────────────────────────

export interface AppState {
  connected: boolean;
  unauthorized: boolean;
  tasks: TaskView[];
  tasksLoaded: boolean;
  /** The whole queue is paused (nothing starts until it is resumed). */
  queuePaused: boolean;
  accounts: AccountView[];
  live: Record<string, LiveState>;
  /** Cloud sync (sidebar state, Settings card, the path alert). null until the server sends it. */
  cloud: CloudStatus | null;
}

let state: AppState = {
  connected: false,
  unauthorized: false,
  tasks: [],
  tasksLoaded: false,
  queuePaused: false,
  accounts: [],
  live: {},
  cloud: null,
};
const listeners = new Set<() => void>();

function setState(update: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const patch = typeof update === "function" ? update(state) : update;
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

// Module-level so React doesn't unsubscribe and resubscribe on every render.
function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/**
 * Like useStore, but changes are rendered as a transition: React can pause that render to handle a
 * keystroke or click first. For views that change many times a second (live task output), so typing
 * and navigating never wait behind them. useSyncExternalStore renders are always blocking.
 */
export function useStoreTransition<T>(selector: (s: AppState) => T, deps: unknown[]): T {
  const [value, setValue] = useState(() => selector(state));
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  useEffect(() => {
    const check = () => {
      const next = selectorRef.current(state);
      startTransition(() => setValue(() => next));
    };
    check(); // pick up what changed in the selector's inputs (deps) or the store since the last render
    return subscribe(check);
    // biome-ignore lint/correctness/useExhaustiveDependencies: deps are caller-supplied
  }, deps);
  return value;
}

export function getState(): AppState {
  return state;
}

export function markUnauthorized() {
  if (!state.unauthorized) setState({ unauthorized: true });
}

export function setAccounts(accounts: AccountView[]) {
  setState({ accounts });
}

const cloudPullListeners = new Set<() => void>();
/** Called whenever changes from another machine were applied here (pages reload what they show). */
export function onCloudPulled(fn: () => void): () => void {
  cloudPullListeners.add(fn);
  return () => cloudPullListeners.delete(fn);
}

export function setCloudStatus(cloud: CloudStatus) {
  const before = state.cloud?.revision;
  setState({ cloud });
  if (before !== undefined && before !== cloud.revision) for (const fn of cloudPullListeners) fn();
}

export function setQueuePaused(queuePaused: boolean) {
  if (state.queuePaused !== queuePaused) setState({ queuePaused });
}

export function setTasks(tasks: TaskView[]) {
  // A task that left the queue (finished, discarded…) no longer has a queue reply box: drop its unsent
  // reply draft and pastes so they don't pile up in localStorage.
  const ids = new Set(tasks.map((t) => t.id));
  for (const t of state.tasks) if (!ids.has(t.id)) forgetDraft(replyDraft(t.id));
  setState({ tasks, tasksLoaded: true });
}

// A running task sends a message for every token and tool call, many a second. Re-rendering the
// live output for each one would keep the main thread busy, so live messages are queued and applied
// together, at most once every LIVE_FLUSH_MS, and the live view renders them as a transition
// (useStoreTransition) that yields to typing and clicks.
type LiveMessage = Extract<
  ServerMessage,
  { type: "task.replay" | "task.event" | "task.raw-replay" | "task.raw" | "task.status" | "task.pulse" }
>;
const LIVE_FLUSH_MS = 100;
// While the window isn't the active one (another app in front, or minimized): once a second is
// plenty, and every flush costs a render, a layout and a paint.
const LIVE_FLUSH_INACTIVE_MS = 1000;
let pendingLive: LiveMessage[] = [];
let liveTimer: ReturnType<typeof setTimeout> | null = null;
/** Tasks whose view is open. Only these keep live output in memory (task.status goes to every queue view). */
const liveTasks = new Set<string>();
/** Tasks whose "Raw output" view is open. Only these are sent, and keep, the CLI's raw lines. */
const rawTasks = new Set<string>();

function queueLive(msg: LiveMessage) {
  if (!liveTasks.has(msg.taskId)) return;
  if ((msg.type === "task.raw" || msg.type === "task.raw-replay") && !rawTasks.has(msg.taskId)) return;
  pendingLive.push(msg);
  // A timer, not requestAnimationFrame: that one stops while the window is hidden and the queue would pile up.
  liveTimer ??= setTimeout(flushLive, isWindowActive() ? LIVE_FLUSH_MS : LIVE_FLUSH_INACTIVE_MS);
}

// Back in the window: show what arrived meanwhile at once, not up to a second later.
onWindowActive((active) => {
  if (!active || liveTimer === null) return;
  clearTimeout(liveTimer);
  flushLive();
});

function flushLive() {
  liveTimer = null;
  const batch = pendingLive.filter((msg) => liveTasks.has(msg.taskId));
  pendingLive = [];
  if (batch.length === 0) return;
  const live = { ...state.live };
  // Each task touched by this batch gets one draft (with its own copy of items), mutated by every
  // message for it, so a burst of tokens doesn't copy the whole item list once per token.
  const drafts = new Map<string, LiveState>();
  const draft = (taskId: string): LiveState => {
    let d = drafts.get(taskId);
    if (!d) {
      const current = live[taskId] ?? emptyLive();
      d = { ...current, items: current.items.slice() };
      drafts.set(taskId, d);
      live[taskId] = d;
    }
    return d;
  };
  // Raw lines are collected per task and appended with one copy, after the other changes.
  const rawAdds = new Map<string, RawLine[]>();
  const flushRaw = (taskId: string) => {
    const adds = rawAdds.get(taskId);
    if (!adds) return;
    rawAdds.delete(taskId);
    appendRaw(draft(taskId), adds);
  };
  for (const msg of batch) {
    const id = msg.taskId;
    switch (msg.type) {
      case "task.replay": {
        // Everything streamed so far, again (the view just opened, or the socket reconnected).
        // Raw lines have their own replay, so the ones already here stay.
        flushRaw(id);
        const next: LiveState = { ...emptyLive(), raw: live[id]?.raw ?? [], rawStart: live[id]?.rawStart ?? 0 };
        for (const e of msg.events) applyEvent(next, e);
        next.lastOutputAt = msg.lastOutputAt ?? null;
        drafts.set(id, next);
        live[id] = next;
        break;
      }
      case "task.raw-replay":
        rawAdds.delete(id);
        replaceRaw(draft(id), msg.raw);
        break;
      case "task.event":
        flushRaw(id); // keep raw lines and events in arrival order
        applyEvent(draft(id), msg.event);
        break;
      case "task.raw": {
        const adds = rawAdds.get(id);
        if (adds) adds.push(msg.raw);
        else rawAdds.set(id, [msg.raw]);
        break;
      }
      case "task.status":
        draft(id).lastStatus = { status: msg.status, detail: msg.detail };
        break;
      case "task.pulse":
        draft(id).lastOutputAt = msg.at;
        break;
    }
  }
  for (const id of [...rawAdds.keys()]) flushRaw(id);
  // Unchanged items keep their array, so views selecting them don't re-render for a status or raw line.
  for (const [id, d] of drafts) {
    const before = state.live[id];
    if (before && d.items.length === before.items.length && d.items.every((item, i) => item === before.items[i])) {
      d.items = before.items;
    }
  }
  setState({ live });
}

/** A task's view closed: forget its output (re-sent as a replay when it opens again). */
function dropLive(taskId: string) {
  liveTasks.delete(taskId);
  if (!(taskId in state.live)) return;
  const live = { ...state.live };
  delete live[taskId];
  setState({ live });
}

/** The server closed a task's view (its repo was hidden): its output is cleared and the view says why. */
function closeLive(taskId: string) {
  if (!liveTasks.has(taskId)) return;
  pendingLive = pendingLive.filter((msg) => msg.taskId !== taskId);
  setState({ live: { ...state.live, [taskId]: { ...emptyLive(), closed: true } } });
}

/** A task's raw view closed: forget its raw lines (thousands of long strings). */
function dropRaw(taskId: string) {
  rawTasks.delete(taskId);
  const current = state.live[taskId];
  if (!current || current.raw.length === 0) return;
  setState({ live: { ...state.live, [taskId]: { ...current, raw: [] } } });
}

// ── Notifications ───────────────────────────────────────────────────────────

function notify(title: string, body: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    // ignore
  }
}

// ── WebSocket client ────────────────────────────────────────────────────────

type MessageListener = (msg: ServerMessage) => void;

class WsClient {
  private socket: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<MessageListener>();
  /** Messages re-sent after every (re)connect, keyed so they can be removed. */
  private readonly persistent = new Map<string, ClientMessage>();
  private readonly taskRefs = new Map<string, number>();
  private started = false;

  start() {
    if (this.started) return;
    this.started = true;
    this.persistent.set("queue", { type: "subscribe", topic: "queue" });
    this.persistent.set("accounts", { type: "subscribe", topic: "accounts" });
    this.persistent.set("cloud", { type: "subscribe", topic: "cloud" });
    // The server only retries cloud sync after an error while a window is the active one.
    this.persistent.set("window", { type: "window", active: isWindowActive() });
    onWindowActive((active) => this.persist("window", { type: "window", active }));
    this.connect();
  }

  private connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${proto}://${location.host}/ws`);
    this.socket = socket;
    socket.onopen = () => {
      this.retry = 0;
      setState({ connected: true });
      for (const msg of this.persistent.values()) socket.send(JSON.stringify(msg));
    };
    socket.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      this.handle(msg);
      for (const l of this.listeners) l(msg);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      setState({ connected: false });
      this.retry += 1;
      // After a few failures, check whether the session itself is gone.
      if (this.retry === 3) {
        fetch("/api/session", { credentials: "same-origin" })
          .then((r) => {
            if (r.status === 401) markUnauthorized();
          })
          .catch(() => {});
      }
      const delay = Math.min(10_000, 500 * 2 ** Math.min(this.retry, 5));
      this.timer = setTimeout(() => this.connect(), delay);
    };
    socket.onerror = () => socket.close();
  }

  private handle(msg: ServerMessage) {
    switch (msg.type) {
      case "queue.updated":
        setTasks(msg.tasks);
        if (msg.paused !== undefined) setQueuePaused(msg.paused);
        break;
      case "accounts.updated":
        setAccounts(msg.accounts);
        break;
      case "cloud.status":
        setCloudStatus(msg.status);
        break;
      case "task.replay":
      case "task.event":
      case "task.raw-replay":
      case "task.raw":
      case "task.status":
      case "task.pulse":
        queueLive(msg);
        break;
      case "task.closed":
        // Not asked for again on a reconnect: the server would refuse it.
        this.unpersist(`task:${msg.taskId}`);
        this.unpersist(`raw:${msg.taskId}`);
        closeLive(msg.taskId);
        break;
      case "scripts.closed":
        this.unpersist(`scripts:${msg.repoId}`);
        break;
      case "repo.closed":
        this.unpersist(`git:${msg.repoId}`);
        break;
      case "notify":
        notify(msg.title, msg.body);
        break;
      default:
        break;
    }
  }

  send(msg: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg));
  }

  addListener(fn: MessageListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Keep `msg` subscribed across reconnects until `remove` is called. */
  persist(key: string, msg: ClientMessage) {
    this.persistent.set(key, msg);
    this.send(msg);
  }

  unpersist(key: string) {
    this.persistent.delete(key);
  }

  subscribeTask(taskId: string): () => void {
    const count = this.taskRefs.get(taskId) ?? 0;
    this.taskRefs.set(taskId, count + 1);
    liveTasks.add(taskId);
    if (count === 0) this.persist(`task:${taskId}`, { type: "subscribe", topic: "task", taskId });
    return () => {
      const n = (this.taskRefs.get(taskId) ?? 1) - 1;
      if (n <= 0) {
        this.taskRefs.delete(taskId);
        this.unpersist(`task:${taskId}`);
        this.send({ type: "unsubscribe", topic: "task", taskId });
        dropLive(taskId);
      } else {
        this.taskRefs.set(taskId, n);
      }
    };
  }

  /** The script runs of a repo (latest per script, then live changes) until the returned function is called. */
  subscribeRepoScripts(repoId: string): () => void {
    this.persist(`scripts:${repoId}`, { type: "subscribe", topic: "repo-scripts", repoId });
    return () => {
      this.unpersist(`scripts:${repoId}`);
      this.send({ type: "unsubscribe", topic: "repo-scripts", repoId });
    };
  }

  /** `repo.changed` whenever the repo's git data changes (the server watches it meanwhile), until the returned function is called. */
  subscribeRepoGit(repoId: string): () => void {
    this.persist(`git:${repoId}`, { type: "subscribe", topic: "repo-git", repoId });
    return () => {
      this.unpersist(`git:${repoId}`);
      this.send({ type: "unsubscribe", topic: "repo-git", repoId });
    };
  }

  private scriptsRefs = 0;

  /** Get `scripts.changed` whenever any repo's script starts or ends, until the returned function is called. */
  subscribeScripts(): () => void {
    if (this.scriptsRefs++ === 0) this.persist("scripts", { type: "subscribe", topic: "scripts" });
    let done = false;
    return () => {
      if (done) return;
      done = true;
      if (--this.scriptsRefs === 0) {
        this.unpersist("scripts");
        this.send({ type: "unsubscribe", topic: "scripts" });
      }
    };
  }

  /** Receive a task's raw CLI lines (the ones kept so far, then new ones) until the returned function is called. */
  subscribeTaskRaw(taskId: string): () => void {
    rawTasks.add(taskId);
    this.persist(`raw:${taskId}`, { type: "subscribe", topic: "task-raw", taskId });
    return () => {
      this.unpersist(`raw:${taskId}`);
      this.send({ type: "unsubscribe", topic: "task-raw", taskId });
      dropRaw(taskId);
    };
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
  }
}

export const ws = new WsClient();
