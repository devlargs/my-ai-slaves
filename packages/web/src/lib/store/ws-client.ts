import type { ClientMessage, ServerMessage } from "@my-ai-slaves/shared";
import { isWindowActive, onWindowActive } from "../window-active";
import { dropLive, dropRaw, keepLive, keepRaw } from "./live-batch";
import { markUnauthorized, setState } from "./state";
import { handleServerMessage } from "./ws-messages";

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
      handleServerMessage(msg, (key) => this.unpersist(key));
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
    keepLive(taskId);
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

  /** A repo's terminal (its output so far, then live) until the returned function is called. */
  subscribeRepoTerminal(repoId: string): () => void {
    this.persist(`terminal:${repoId}`, { type: "subscribe", topic: "repo-terminal", repoId });
    return () => {
      this.unpersist(`terminal:${repoId}`);
      this.send({ type: "unsubscribe", topic: "repo-terminal", repoId });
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
    keepRaw(taskId);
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
