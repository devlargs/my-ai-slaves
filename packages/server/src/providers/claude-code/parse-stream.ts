import { formatLocalIso, type StreamEvent, type TokenUsage, type UsageLimits, type UsageWindow } from "@my-ai-slaves/shared";
import { epochToIso } from "../reset-time";
import { type ExitInfo, fullText, preview, type StreamParser } from "../spawn";
import type { RunResult } from "../types";
import { addUsage, emptyUsage, fromAnthropicUsage, fromClaudeModelUsage, hasTokens } from "../usage";
import { type ClaudeRunFacts, detectClaudeLimit, detectClaudeLoggedOut } from "./detect-limit";

const FILE_EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

type Json = Record<string, any>;

/** What a tool call is shown as: the field that says what it does (a path, a command…), else its arguments. */
function toolInputText(name: string, input: Json | undefined): unknown {
  if (!input) return "";
  // A repo skill / command being used: shown as `/<name> <args>`, like you'd type it.
  if (name === "Skill" && typeof input.skill === "string") return `/${input.skill}${input.args ? ` ${input.args}` : ""}`;
  const pick = input.file_path ?? input.notebook_path ?? input.path ?? input.command ?? input.pattern ?? input.url ??
    input.description ?? input.prompt;
  return pick ?? input;
}

function summarizeToolInput(name: string, input: Json | undefined): string {
  return preview(toolInputText(name, input), 140);
}

function toolResultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((c) => (typeof c?.text === "string" ? c.text : "")).join(" ");
  }
  return "";
}

function usageWindowOf(window: Json | undefined): UsageWindow | null {
  if (typeof window?.utilization !== "number" || typeof window.resetsAt !== "number") return null;
  if (!Number.isFinite(window.utilization) || window.utilization < 0) return null;
  return { utilization: window.utilization, resetsAt: epochToIso(window.resetsAt) };
}

/**
 * The 5-hour session and weekly windows of a `rate_limit_event` (`unifiedWindows`, read by the CLI
 * from the API's rate-limit headers), or null when it carries neither.
 */
export function usageLimitsOf(info: Json | undefined, now: Date): UsageLimits | null {
  const windows = info?.unifiedWindows as Json | undefined;
  const session = usageWindowOf(windows?.five_hour);
  const weekly = usageWindowOf(windows?.seven_day);
  if (!session && !weekly) return null;
  return { session, weekly, updatedAt: formatLocalIso(now) };
}

/**
 * Parses `claude -p --output-format stream-json --verbose --include-partial-messages`.
 * Messages from subagents (parent_tool_use_id set) are left to the raw view.
 */
export class ClaudeStreamParser implements StreamParser {
  sessionId: string | null = null;
  private readonly facts: ClaudeRunFacts = {
    rateLimitRejected: null,
    assistantErrors: [],
    result: null,
    stderrTail: "",
    agentOutput: false,
  };
  /** Assistant message id → its usage (every message of one turn repeats the same usage). */
  private readonly stepUsage = new Map<string, TokenUsage>();
  private resultUsage: TokenUsage | null = null;

  constructor(
    private readonly expectedPermissionMode: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  onLine(line: string): StreamEvent[] {
    if (!line.trim().startsWith("{")) return [];
    const msg = JSON.parse(line) as Json;
    const topLevel = msg.parent_tool_use_id == null;

    switch (msg.type) {
      case "system": {
        if (msg.subtype === "init") {
          this.sessionId = msg.session_id ?? null;
          const events: StreamEvent[] = [
            {
              kind: "init",
              sessionId: msg.session_id ?? "",
              model: msg.model ?? "",
              permissionMode: msg.permissionMode ?? "",
            },
          ];
          if (msg.permissionMode && msg.permissionMode !== this.expectedPermissionMode) {
            events.push({
              kind: "warning",
              text: `Asked for permission mode "${this.expectedPermissionMode}" but the run started in "${msg.permissionMode}" (auto mode may be unavailable for this model/account), so edits or commands may be denied.`,
            });
          }
          return events;
        }
        if (msg.subtype === "api_retry") {
          return [
            {
              kind: "warning",
              text: `API retry ${msg.attempt}/${msg.max_retries} (${msg.error ?? "error"}${msg.error_status ? ` ${msg.error_status}` : ""})`,
            },
          ];
        }
        if (msg.subtype === "permission_denied") {
          return [{ kind: "warning", text: `Permission denied: ${preview(msg.tool_name ?? msg.message ?? msg, 160)}` }];
        }
        return [];
      }

      case "stream_event": {
        const event = msg.event as Json | undefined;
        if (topLevel && event?.type === "content_block_delta" && event.delta?.type === "text_delta") {
          return [{ kind: "text-delta", text: String(event.delta.text ?? "") }];
        }
        return [];
      }

      case "assistant": {
        if (typeof msg.error === "string") this.facts.assistantErrors.push(msg.error);
        const id = msg.message?.id;
        if (typeof id === "string" && msg.message?.usage) this.stepUsage.set(id, fromAnthropicUsage(msg.message.usage));
        const content = (msg.message?.content ?? []) as Json[];
        // The CLI reports a limit / login error as an assistant message with `error` set: not agent output.
        if (typeof msg.error !== "string" && content.some((b) => (b.type === "text" && b.text) || b.type === "tool_use")) {
          this.facts.agentOutput = true;
        }
        if (!topLevel) return [];
        const events: StreamEvent[] = [];
        for (const block of content) {
          if (block.type === "text" && block.text) events.push({ kind: "message", text: block.text });
          if (block.type === "tool_use") {
            const summary = summarizeToolInput(block.name, block.input);
            const detail = fullText(toolInputText(block.name, block.input), summary);
            events.push({ kind: "tool-start", callId: block.id, tool: block.name, summary, ...(detail ? { detail } : {}) });
            const path = block.input?.file_path ?? block.input?.notebook_path;
            if (FILE_EDIT_TOOLS.has(block.name) && path) events.push({ kind: "file-edit", path });
          }
        }
        return events;
      }

      case "user": {
        if (!topLevel) return [];
        const content = msg.message?.content;
        if (!Array.isArray(content)) return [];
        return content
          .filter((b: Json) => b.type === "tool_result")
          .map((b: Json) => {
            const text = toolResultText(b.content);
            const summary = preview(text, 160);
            const output = fullText(text, summary);
            return { kind: "tool-end" as const, callId: b.tool_use_id, ok: !b.is_error, summary, ...(output ? { output } : {}) };
          });
      }

      case "rate_limit_event": {
        const info = msg.rate_limit_info as Json | undefined;
        const limits = usageLimitsOf(info, this.now());
        const usage: StreamEvent[] = limits ? [{ kind: "usage-limits", limits }] : [];
        if (info?.status === "rejected") {
          this.facts.rateLimitRejected = { resetsAt: info.resetsAt, errorCode: info.errorCode, rateLimitType: info.rateLimitType };
          return [...usage, { kind: "warning", text: "Usage limit reached for this account." }];
        }
        if (info?.status === "allowed_warning") {
          const pct = typeof info.utilization === "number" ? ` (${Math.round(info.utilization * 100)}% used)` : "";
          return [...usage, { kind: "warning", text: `Approaching this account's usage limit${pct}.` }];
        }
        return usage;
      }

      case "result": {
        this.facts.result = msg;
        // modelUsage covers subagents too; the result's own usage is the fallback.
        const usage = fromClaudeModelUsage(msg.modelUsage) ?? fromAnthropicUsage(msg.usage);
        if (typeof msg.total_cost_usd === "number") usage.costUsd = msg.total_cost_usd;
        this.resultUsage = usage;
        this.sessionId = msg.session_id ?? this.sessionId;
        return [];
      }

      default:
        return [];
    }
  }

  /**
   * The result line's totals; a run stopped before it gets the sum of its steps (their output
   * counts are only what the API had reported when each message started, so they run low).
   */
  get usage(): TokenUsage | null {
    if (this.resultUsage && (hasTokens(this.resultUsage) || this.resultUsage.costUsd !== null)) return this.resultUsage;
    const total = emptyUsage();
    for (const step of this.stepUsage.values()) addUsage(total, step);
    return hasTokens(total) ? total : null;
  }

  finish(exit: ExitInfo, stderrTail: string): RunResult {
    this.facts.stderrTail = stderrTail;
    const result = this.facts.result;

    if (result && result.subtype === "success" && !result.is_error && exit.code === 0) {
      return {
        outcome: "success",
        sessionId: this.sessionId,
        resultText: String(result.result ?? ""),
        costUsd: typeof (result as Json).total_cost_usd === "number" ? (result as Json).total_cost_usd : null,
      };
    }

    const limit = detectClaudeLimit(this.facts, this.now());
    if (limit) return { outcome: "limit", limit, sessionId: this.sessionId };

    const loggedOut = detectClaudeLoggedOut(this.facts);
    if (loggedOut) return { outcome: "logged-out", message: loggedOut };

    const message =
      result?.result ||
      result?.errors?.join("; ") ||
      (result?.subtype && result.subtype !== "success" ? `Run ended with ${result.subtype}` : "") ||
      stderrTail.trim().split("\n").at(-1) ||
      `claude exited with code ${exit.code ?? exit.signal}`;
    return { outcome: "failed", exitCode: exit.code, message, stderrTail };
  }
}
