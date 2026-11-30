import type { UsageLimits } from "./schemas/accounts";
import type { Attachment } from "./schemas/attachment";

/** Normalized live events from either CLI, as streamed to the browser. */
export type StreamEvent =
  | { kind: "init"; sessionId: string; model: string; permissionMode: string }
  /** Partial assistant text as it is generated. */
  | { kind: "text-delta"; text: string }
  /** A complete assistant message. Replaces any text-delta accumulated since the last message/tool. */
  | { kind: "message"; text: string }
  | { kind: "tool-start"; callId: string; tool: string; summary: string }
  | { kind: "tool-end"; callId: string; ok: boolean; summary: string }
  | { kind: "file-edit"; path: string }
  | { kind: "warning"; text: string }
  /**
   * The subscription's usage windows, as the CLI reported them mid-run. Kept by the server for the
   * account (Settings → Subscriptions), never shown in the live output.
   */
  | { kind: "usage-limits"; limits: UsageLimits }
  /**
   * What you sent at the start of a run (the task message, or a reply), so the live output reads as a
   * conversation. Added by the app, never sent to the CLI.
   */
  | { kind: "user"; text: string; reply: boolean; attachments: Attachment[]; prompts: string[]; skills?: string[] };

export interface RawLine {
  src: "stdout" | "stderr";
  line: string;
}
