import type { Attachment, BackgroundTaskEnd, BackgroundTaskType, RawLine } from "@my-ai-slaves/shared";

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
