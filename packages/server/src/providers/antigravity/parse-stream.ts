import type { StreamEvent, TokenUsage } from "@my-ai-slaves/shared";
import { type ExitInfo, fullText, preview, type StreamParser } from "../spawn";
import type { RunResult } from "../types";
import { detectAntigravityLimit, detectAntigravityLoggedOut } from "./detect-limit";

type Json = Record<string, any>;

const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** The result's `usage` (input_tokens, output_tokens, thinking_tokens, cache_read_tokens): thinking counts as output. */
export function fromAntigravityUsage(usage: unknown): TokenUsage | null {
  if (!usage || typeof usage !== "object") return null;
  const u = usage as Json;
  const result: TokenUsage = {
    inputTokens: count(u.input_tokens),
    outputTokens: count(u.output_tokens) + count(u.thinking_tokens),
    cacheReadTokens: count(u.cache_read_tokens),
    cacheWriteTokens: 0,
    costUsd: null,
  };
  return result.inputTokens + result.outputTokens + result.cacheReadTokens > 0 ? result : null;
}

const FILE_KEYS = ["TargetFile", "AbsolutePath", "FilePath", "file_path", "path"];
const EDIT_TOOL = /write|edit|replace|create|delete|patch/i;

function fileOf(params: Json): string | null {
  for (const key of FILE_KEYS) if (typeof params[key] === "string") return params[key];
  return null;
}

function inputOf(params: Json): unknown {
  return params.CommandLine ?? params.command ?? fileOf(params) ?? params.Query ?? params.query ?? params.pattern ?? params;
}

/**
 * Why a run that only met denied permissions failed, and what to do. No allow-rule hint: agy's rules match a command
 * by prefix only (`command(ls)` also runs `ls && touch x`), so they're no safer than skip-permissions.
 */
export function deniedMessage(denied: string[], planMode: boolean): string {
  const list = denied.map((d) => `"${d}"`).join(", ");
  const how = planMode
    ? "Ask and Plan run Gemini in plan mode, where it can read files but not run commands: queue it as a normal task to let it run them."
    : "Set Gemini's permission mode to skip-permissions in Settings to let it run them.";
  return `Gemini stopped without a reply: the Antigravity CLI denied the ${list} permission, which it can't ask for when it runs headless. ${how}`;
}

/**
 * Parses `agy --output-format stream-json`: `{"event":"init","conversation_id"}`, `{"event":"step_update",
 * "step_update":{step_index, state: ACTIVE|DONE, step_type, text_delta, tool_name, tool_info}}` and
 * `{"event":"result","result":{status, response, error, usage}}`. An `agent_response` step streams its text as
 * ACTIVE deltas and ends DONE; a `tool` step starts when first seen and ends DONE.
 */
export class AntigravityStreamParser implements StreamParser {
  sessionId: string | null = null;
  usage: TokenUsage | null = null;
  /** The result is in: the run is over whatever the process does next. */
  settled = false;
  private result: Json | null = null;
  private buffer = "";
  /** The agent wrote text or ran a tool: a failure is then never read as a limit / logout. */
  private sawOutput = false;
  /** The agent wrote reply text (a tool call alone isn't a reply). */
  private sawText = false;
  private readonly toolsStarted = new Set<string>();

  /** `planMode`: the run is an Ask or Plan (`--mode plan`), where the Settings permission mode doesn't apply. */
  constructor(
    private readonly limitPatterns: string[],
    private readonly planMode = false,
  ) {}

  private flushText(): StreamEvent[] {
    const text = this.buffer;
    this.buffer = "";
    return text.trim() ? [{ kind: "message", text }] : [];
  }

  onLine(line: string): StreamEvent[] {
    if (!line.trim().startsWith("{")) return [];
    const msg = JSON.parse(line) as Json;
    if (typeof msg.conversation_id === "string") this.sessionId = msg.conversation_id;

    switch (msg.event) {
      case "init": {
        const init = (msg.init ?? {}) as Json;
        return [
          {
            kind: "init",
            sessionId: this.sessionId ?? "",
            model: String(init.model ?? msg.model ?? ""),
            permissionMode: String(init.permission_mode ?? ""),
          },
        ];
      }
      case "step_update":
        return this.step((msg.step_update ?? {}) as Json);
      case "result": {
        const result = (msg.result ?? {}) as Json;
        this.result = result;
        this.settled = true;
        if (typeof result.conversation_id === "string") this.sessionId = result.conversation_id;
        this.usage = fromAntigravityUsage(result.usage) ?? this.usage;
        // A response the stream never showed (no deltas): show it now.
        if (!this.buffer && !this.sawOutput && typeof result.response === "string" && result.response.trim()) {
          this.sawOutput = true;
          this.sawText = true;
          return [{ kind: "message", text: result.response }, { kind: "turn-end" }];
        }
        return [...this.flushText(), { kind: "turn-end" }];
      }
      default:
        return [];
    }
  }

  private step(step: Json): StreamEvent[] {
    if (typeof step.conversation_id === "string") this.sessionId = step.conversation_id;
    // A tool step ends DONE, or ERROR when it failed (a denied permission, for one).
    const done = step.state === "DONE" || step.state === "ERROR";
    if (step.step_type === "agent_response") {
      const delta = typeof step.text_delta === "string" ? step.text_delta : "";
      if (delta.trim()) {
        this.sawOutput = true;
        this.sawText = true;
      }
      if (!done) {
        this.buffer += delta;
        return delta ? [{ kind: "text-delta", text: delta }] : [];
      }
      // DONE may carry the last chunk or the whole text again.
      if (delta && !(this.buffer && delta.startsWith(this.buffer))) this.buffer += delta;
      else if (delta) this.buffer = delta;
      return this.flushText();
    }
    if (step.step_type === "tool") {
      this.sawOutput = true;
      const info = (step.tool_info ?? {}) as Json;
      const name = String(step.tool_name ?? info.name ?? "tool");
      const params = (info.parameters ?? {}) as Json;
      const callId = `step-${step.step_index ?? name}`;
      const events: StreamEvent[] = [];
      if (!this.toolsStarted.has(callId)) {
        this.toolsStarted.add(callId);
        events.push(...this.flushText());
        const input = inputOf(params);
        const summary = preview(input, 140);
        const detail = fullText(input, summary);
        events.push({ kind: "tool-start", callId, tool: name, summary, ...(detail ? { detail } : {}) });
        const file = fileOf(params);
        if (file && EDIT_TOOL.test(name)) events.push({ kind: "file-edit", path: file });
      }
      if (done) {
        const error = info.error as Json | undefined;
        const value = error ? (error.message ?? error) : (info.output ?? "");
        const summary = preview(value, 160);
        const output = fullText(value, summary);
        events.push({ kind: "tool-end", callId, ok: !error, summary, ...(output ? { output } : {}) });
      }
      return events;
    }
    return [];
  }

  /**
   * The actions headless mode couldn't ask for and denied, when the agent then gave no reply: the CLI still says
   * SUCCESS, but nothing was done.
   */
  private deniedWithoutReply(): string[] {
    const denied = this.result?.denied_actions;
    if (!Array.isArray(denied) || denied.length === 0) return [];
    if (this.sawText || (typeof this.result?.response === "string" && this.result.response.trim())) return [];
    const names = denied.map((d: unknown) => {
      const a = (d && typeof d === "object" ? d : {}) as Json;
      return String(a.action ?? a.display_name ?? "an action");
    });
    return [...new Set(names)];
  }

  finish(exit: ExitInfo, stderrTail: string): RunResult {
    const denied = this.deniedWithoutReply();
    if (denied.length > 0) {
      return { outcome: "failed", exitCode: exit.code, message: deniedMessage(denied, this.planMode), stderrTail };
    }
    const status = typeof this.result?.status === "string" ? this.result.status.toUpperCase() : null;
    // The result decides: the run may have been stopped after it (see AntigravityAdapter).
    if (status === "SUCCESS" || (status === null && exit.code === 0 && this.sawOutput)) {
      return { outcome: "success", sessionId: this.sessionId, resultText: String(this.result?.response ?? ""), costUsd: null };
    }
    const error = this.result?.error as Json | string | undefined;
    const errorText = typeof error === "string" ? error : error ? String(error.message ?? JSON.stringify(error)) : "";
    if (!this.sawOutput) {
      const text = `${errorText}\n${stderrTail}`;
      const limit = detectAntigravityLimit(text, this.limitPatterns);
      if (limit) return { outcome: "limit", limit, sessionId: this.sessionId };
      const loggedOut = detectAntigravityLoggedOut(text);
      if (loggedOut) return { outcome: "logged-out", message: loggedOut };
    }
    return {
      outcome: "failed",
      exitCode: exit.code,
      message: errorText.trim() || stderrTail.trim().split("\n").at(-1) || `agy exited with code ${exit.code ?? exit.signal}`,
      stderrTail,
    };
  }
}
