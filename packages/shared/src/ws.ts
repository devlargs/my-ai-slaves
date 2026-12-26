/**
 * One WebSocket at /ws (same origin). JSON text frames.
 */
import type { AccountView, CloudStatus, LoginState, ScriptRun, ScriptRunInfo, TaskView, TerminalSnapshot } from "./api";
import type { QueuedTaskStatus } from "./schemas/queue";
import type { RawLine, StreamEvent } from "./stream";

export type ClientMessage =
  | { type: "subscribe"; topic: "queue" | "accounts" }
  /** Cloud sync's state (synced / syncing / offline…), sent again whenever it changes. */
  | { type: "subscribe"; topic: "cloud" }
  | { type: "subscribe"; topic: "task"; taskId: string }
  | { type: "unsubscribe"; topic: "task"; taskId: string }
  /**
   * The raw CLI lines of a task, only while its "Raw output" view is open: they are most of what a
   * run sends (every token and tool chunk is a line), and nothing else shows them.
   */
  | { type: "subscribe"; topic: "task-raw"; taskId: string }
  | { type: "unsubscribe"; topic: "task-raw"; taskId: string }
  /** The script runs of a repo (output included), only while its Scripts panel is open. */
  | { type: "subscribe"; topic: "repo-scripts"; repoId: string }
  | { type: "unsubscribe"; topic: "repo-scripts"; repoId: string }
  /**
   * That a repo's git data changed (a commit, checkout, pull… made anywhere, a terminal included), only
   * while its commit graph is open: the server watches the repo's git folder just as long.
   */
  | { type: "subscribe"; topic: "repo-git"; repoId: string }
  | { type: "unsubscribe"; topic: "repo-git"; repoId: string }
  /** That some repo's script started or ended (no names: the Running Scripts page fetches the list). */
  | { type: "subscribe"; topic: "scripts" }
  | { type: "unsubscribe"; topic: "scripts" }
  /** A repo's terminal, only while its dialog is open. */
  | { type: "subscribe"; topic: "repo-terminal"; repoId: string }
  | { type: "unsubscribe"; topic: "repo-terminal"; repoId: string }
  /** Keys typed into it / its new size (ignored unless subscribed to that repo's terminal). */
  | { type: "terminal.input"; repoId: string; data: string }
  | { type: "terminal.resize"; repoId: string; cols: number; rows: number }
  /**
   * Whether this tab's window is the active one (visible and focused), sent on connect and on every
   * change. Cloud sync only retries after an error while some window is.
   */
  | { type: "window"; active: boolean };

export type ServerMessage =
  /** `paused`: whether the whole queue is paused (absent from an older server = not paused). */
  | { type: "queue.updated"; tasks: TaskView[]; paused?: boolean }
  | { type: "accounts.updated"; accounts: AccountView[] }
  | { type: "cloud.status"; status: CloudStatus }
  /** Progress of an in-app login (sent to `accounts` subscribers). */
  | { type: "login.updated"; login: LoginState }
  /** Sent right after subscribing to a task: everything streamed so far. */
  | {
      type: "task.replay";
      taskId: string;
      events: StreamEvent[];
      /** When the running CLI last wrote anything (epoch ms), if it is running. */
      lastOutputAt?: number;
    }
  /**
   * The running CLI wrote something (at most one every few seconds): it is still alive and working,
   * even while nothing shows in the output (thinking, a slow tool).
   */
  | { type: "task.pulse"; taskId: string; at: number }
  | { type: "task.event"; taskId: string; event: StreamEvent }
  /** Sent right after subscribing to a task's raw lines: the ones kept so far. */
  | { type: "task.raw-replay"; taskId: string; raw: RawLine[] }
  /** One new raw line, to `task-raw` subscribers only. */
  | { type: "task.raw"; taskId: string; raw: RawLine }
  | { type: "task.status"; taskId: string; status: QueuedTaskStatus | "done" | "failed"; detail: string | null }
  /**
   * The task's repo was hidden (Settings → Security) while its view was open: its `task` and `task-raw`
   * subscriptions are dropped and nothing more is sent for it.
   */
  | { type: "task.closed"; taskId: string }
  /** Sent right after subscribing to a repo's scripts: its latest run of each script. */
  | { type: "scripts.replay"; repoId: string; runs: ScriptRun[] }
  /** The repo was hidden while its Scripts panel was open: its `repo-scripts` subscription is dropped. */
  | { type: "scripts.closed"; repoId: string }
  /** A script run started or ended. */
  | { type: "script.updated"; repoId: string; run: ScriptRunInfo }
  /** New output of a running script (batched, about 10 per second at most). */
  | { type: "script.output"; repoId: string; runId: string; chunk: string }
  /** The repo's git data changed (to its `repo-git` subscribers): read the graph again. */
  | { type: "repo.changed"; repoId: string }
  /** The repo was hidden while its graph was open: its `repo-git` subscription is dropped. */
  | { type: "repo.closed"; repoId: string }
  /** Some script started or ended (to `scripts` subscribers). */
  | { type: "scripts.changed" }
  /** A repo's terminal from the start: sent right after subscribing, and when a new shell starts (null = none yet). */
  | { type: "terminal.replay"; repoId: string; terminal: TerminalSnapshot | null }
  | { type: "terminal.output"; repoId: string; chunk: string }
  | { type: "terminal.ended"; repoId: string; exitCode: number | null }
  /** The repo was hidden while its terminal was open: its `repo-terminal` subscription is dropped. */
  | { type: "terminal.closed"; repoId: string }
  /** Show a browser notification. */
  | { type: "notify"; taskId: string; title: string; body: string };
