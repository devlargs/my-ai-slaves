import type { UsageLimits } from "./schemas/accounts";
import type { Attachment } from "./schemas/attachment";

export type BackgroundTaskType = "agent" | "command" | "other";
export type BackgroundTaskEnd = "completed" | "failed" | "stopped";

/** A background subagent's message or tool call: the same shapes as the main output's. */
export type BackgroundActivity =
  | { kind: "message"; text: string }
  | { kind: "tool-start"; callId: string; tool: string; summary: string; detail?: string }
  | { kind: "tool-end"; callId: string; ok: boolean; summary: string; output?: string };

/** Normalized live events from either CLI, as streamed to the browser. */
export type StreamEvent =
  | { kind: "init"; sessionId: string; model: string; permissionMode: string }
  /** Partial assistant text as it is generated. */
  | { kind: "text-delta"; text: string }
  /** A complete assistant message. Replaces any text-delta accumulated since the last message/tool. */
  | { kind: "message"; text: string }
  /**
   * `summary` is a one-line preview; `detail` the whole input (a command, a path, the arguments), kept
   * only when it says more than the summary, for the live output's full view.
   */
  | { kind: "tool-start"; callId: string; tool: string; summary: string; detail?: string }
  /** `summary` is a one-line preview of the result; `output` the whole of it (capped), when longer. */
  | { kind: "tool-end"; callId: string; ok: boolean; summary: string; output?: string }
  | { kind: "file-edit"; path: string }
  | { kind: "warning"; text: string }
  /**
   * Something the CLI runs in the background while the agent goes on (a subagent, a command) started
   * (`done: false`) or ended. The CLI stays running until they end, so the live output says it waits on them.
   */
  | {
      kind: "background";
      id: string;
      description: string;
      done: boolean;
      /** A subagent, a shell command, or something else the CLI runs. Absent from older servers. */
      taskType?: BackgroundTaskType;
      /** How it ended (on `done: true`). */
      status?: BackgroundTaskEnd;
      /** What it reported when it ended (on `done: true`). */
      summary?: string;
    }
  /** How far a background task got: the CLI's latest progress report for it. */
  | {
      kind: "background-progress";
      id: string;
      /** The tool it used last. */
      lastTool?: string;
      summary?: string;
      tokens: number;
      toolUses: number;
      durationMs: number;
    }
  /**
   * What a background subagent said or did (its own message or tool call): shown in that task's view,
   * never in the task's main output.
   */
  | { kind: "background-activity"; id: string; event: BackgroundActivity }
  /** The CLI started (`on: true`) or finished compacting the conversation, which can take minutes and shows nothing else. */
  | { kind: "compacting"; on: boolean }
  /** The agent's turn is over (Claude's `result`): whatever the CLI does after it, the agent isn't working on it. */
  | { kind: "turn-end" }
  /**
   * The subscription's usage windows, as the CLI reported them mid-run. Kept by the server for the
   * account (Settings → Subscriptions), never shown in the live output.
   */
  | { kind: "usage-limits"; limits: UsageLimits }
  /**
   * What you sent at the start of a run (the task message, or a reply), so the live output reads as a
   * conversation. Added by the app, never sent to the CLI.
   */
  | {
      kind: "user";
      text: string;
      reply: boolean;
      attachments: Attachment[];
      prompts: string[];
      skills?: string[];
      /** When the run started (ISO): the start of the prompt's timer. */
      at?: string;
    }
  /** The run that the last `user` event started has ended (ISO time): its timer stops there. Added by the app. */
  | { kind: "run-end"; at: string };

export interface RawLine {
  src: "stdout" | "stderr";
  line: string;
}
