import {
  type BackgroundActivity,
  type BackgroundTaskEnd,
  type BackgroundTaskType,
  formatLocalIso,
  type StreamEvent, type TokenUsage, type UsageLimits, type UsageWindow } from "@my-ai-slaves/shared";
import { epochToIso } from "../reset-time";
import { type ExitInfo, fullText, preview, type StreamParser } from "../spawn";
import type { RunResult } from "../types";
import { addUsage, emptyUsage, fromAnthropicUsage, fromClaudeModelUsage, hasTokens } from "../usage";
import { type ClaudeRunFacts, detectClaudeLimit, detectClaudeLoggedOut } from "./detect-limit";

const FILE_EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
/** The tools that start a subagent. */
const AGENT_TOOLS = new Set(["Agent", "Task"]);
/** A background task's messages and tool calls kept from before it was backgrounded. */
export const BACKGROUND_ACTIVITY_CAP = 300;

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

/** One assistant message's text and tool calls, as live events. */
function assistantActivity(content: Json[]): BackgroundActivity[] {
  const events: BackgroundActivity[] = [];
  for (const block of content) {
    if (block.type === "text" && block.text) events.push({ kind: "message", text: block.text });
    if (block.type === "tool_use") {
      const summary = summarizeToolInput(block.name, block.input);
      const detail = fullText(toolInputText(block.name, block.input), summary);
      events.push({ kind: "tool-start", callId: block.id, tool: block.name, summary, ...(detail ? { detail } : {}) });
    }
  }
  return events;
}

/** One user message's tool results, as live events. */
function toolResults(content: unknown): BackgroundActivity[] {
  if (!Array.isArray(content)) return [];
  return content
    .filter((b: Json) => b?.type === "tool_result")
    .map((b: Json) => {
      const text = toolResultText(b.content);
      const summary = preview(text, 160);
      const output = fullText(text, summary);
      return { kind: "tool-end" as const, callId: b.tool_use_id, ok: !b.is_error, summary, ...(output ? { output } : {}) };
    });
}

function taskTypeOf(type: unknown): BackgroundTaskType | null {
  if (type === "local_agent" || type === "remote_agent") return "agent";
  if (type === "local_bash") return "command";
  return typeof type === "string" ? "other" : null;
}

function taskEndOf(status: unknown): BackgroundTaskEnd | null {
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  if (status === "killed" || status === "stopped") return "stopped";
  return null;
}

interface CliTask {
  description: string;
  /** Said to run in the background (and so listed). */
  shown: boolean;
  ended: boolean;
  taskType: BackgroundTaskType;
  /** The tool call that started it (a subagent's Agent call). */
  toolUseId: string | null;
  /** Its activity from before it was backgrounded, sent when it is (the newest BACKGROUND_ACTIVITY_CAP). */
  pending: BackgroundActivity[];
  /** Its last progress report, to send only changes. */
  progress: string;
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
 * Messages from subagents (`agent_id` or `parent_tool_use_id` set) never reach the main output; a
 * background subagent's are sent as its `background-activity`, the rest are left to the raw view.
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
  /** The CLI's tasks (subagents, commands) by id: what each is, and whether it was said to run in the background. */
  private readonly tasks = new Map<string, CliTask>();
  /** The main thread's Agent / Task tool calls: a task started by one is a subagent. */
  private readonly agentCalls = new Set<string>();
  private compacting = false;

  constructor(
    private readonly expectedPermissionMode: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  onLine(line: string): StreamEvent[] {
    if (!line.trim().startsWith("{")) return [];
    const msg = JSON.parse(line) as Json;
    const topLevel = msg.parent_tool_use_id == null && msg.agent_id == null;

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
        if (msg.subtype === "status") {
          const on = msg.status === "compacting";
          if (on === this.compacting) return [];
          this.compacting = on;
          return [{ kind: "compacting", on }];
        }
        return this.onTaskMessage(msg);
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
        if (!topLevel) return this.subagentActivity(msg, assistantActivity(content));
        const events: StreamEvent[] = [];
        for (const block of content) {
          if (block.type === "text" && block.text) events.push({ kind: "message", text: block.text });
          if (block.type === "tool_use") {
            const summary = summarizeToolInput(block.name, block.input);
            const detail = fullText(toolInputText(block.name, block.input), summary);
            events.push({ kind: "tool-start", callId: block.id, tool: block.name, summary, ...(detail ? { detail } : {}) });
            if (AGENT_TOOLS.has(block.name) && typeof block.id === "string") this.agentCalls.add(block.id);
            const path = block.input?.file_path ?? block.input?.notebook_path;
            if (FILE_EDIT_TOOLS.has(block.name) && path) events.push({ kind: "file-edit", path });
          }
        }
        return events;
      }

      case "user": {
        const results = toolResults(msg.message?.content);
        return topLevel ? results : this.subagentActivity(msg, results);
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
        const ended: StreamEvent[] = [{ kind: "turn-end" }];
        // modelUsage covers subagents too; the result's own usage is the fallback.
        const usage = fromClaudeModelUsage(msg.modelUsage) ?? fromAnthropicUsage(msg.usage);
        if (typeof msg.total_cost_usd === "number") usage.costUsd = msg.total_cost_usd;
        this.resultUsage = usage;
        this.sessionId = msg.session_id ?? this.sessionId;
        if (this.compacting) {
          this.compacting = false;
          ended.unshift({ kind: "compacting", on: false });
        }
        return ended;
      }

      default:
        return [];
    }
  }

  /**
   * A subagent's own message or tool results: sent as its background task's activity once it runs in
   * the background, kept until then (it may be moved there later), else dropped (the raw view has it).
   */
  private subagentActivity(msg: Json, activity: BackgroundActivity[]): StreamEvent[] {
    if (activity.length === 0) return [];
    const agentId = typeof msg.agent_id === "string" ? msg.agent_id : null;
    let id: string | null = agentId !== null && this.tasks.has(agentId) ? agentId : null;
    if (id === null && typeof msg.parent_tool_use_id === "string") {
      for (const [taskId, task] of this.tasks) if (task.toolUseId === msg.parent_tool_use_id) id = taskId;
    }
    const task = id === null ? undefined : this.tasks.get(id);
    if (id === null || !task || task.ended) return [];
    if (task.shown) return activity.map((event) => ({ kind: "background-activity", id, event }));
    task.pending.push(...activity);
    if (task.pending.length > BACKGROUND_ACTIVITY_CAP) task.pending.splice(0, task.pending.length - BACKGROUND_ACTIVITY_CAP);
    return [];
  }

  /**
   * The CLI's own task messages: what it runs in the background (subagents, commands) while the agent
   * goes on, or after its last reply. The CLI doesn't end before they do, so the live output says so.
   * A task run in the foreground is already shown as its open tool call.
   */
  private onTaskMessage(msg: Json): StreamEvent[] {
    const id = typeof msg.task_id === "string" ? msg.task_id : null;
    const track = (taskId: string, description: string, taskType: BackgroundTaskType | null, toolUseId: unknown): CliTask => {
      let task = this.tasks.get(taskId);
      const callId = typeof toolUseId === "string" ? toolUseId : null;
      const type = taskType ?? (callId !== null && this.agentCalls.has(callId) ? "agent" : null);
      if (!task) {
        task = { description, shown: false, ended: false, taskType: type ?? "other", toolUseId: callId, pending: [], progress: "" };
        this.tasks.set(taskId, task);
      } else {
        if (description) task.description = description;
        if (type) task.taskType = type;
        if (callId !== null) task.toolUseId = callId;
      }
      return task;
    };
    const show = (taskId: string, task: CliTask): StreamEvent[] => {
      if (task.shown || task.ended) return [];
      task.shown = true;
      const events: StreamEvent[] = [
        { kind: "background", id: taskId, description: task.description, done: false, taskType: task.taskType },
      ];
      for (const event of task.pending) events.push({ kind: "background-activity", id: taskId, event });
      task.pending = [];
      return events;
    };
    const end = (taskId: string, status: BackgroundTaskEnd | null, summary: string): StreamEvent[] => {
      const task = this.tasks.get(taskId);
      if (!task) return [];
      if (!task.shown) {
        // Never in the background: shown as its tool call, and its activity isn't needed any more.
        this.tasks.delete(taskId);
        return [];
      }
      // Already ended (it left the background list): only a later report of how it ended is sent.
      if (task.ended && !status && !summary) return [];
      task.ended = true;
      return [
        {
          kind: "background",
          id: taskId,
          description: task.description,
          done: true,
          taskType: task.taskType,
          ...(status ? { status } : {}),
          ...(summary ? { summary } : {}),
        },
      ];
    };
    const progress = (taskId: string, report: Json): StreamEvent[] => {
      const task = this.tasks.get(taskId);
      const usage = (report.usage ?? {}) as Json;
      if (!task?.shown || typeof usage !== "object") return [];
      const event: Extract<StreamEvent, { kind: "background-progress" }> = {
        kind: "background-progress",
        id: taskId,
        ...(typeof report.last_tool_name === "string" && report.last_tool_name ? { lastTool: report.last_tool_name } : {}),
        ...(typeof report.summary === "string" && report.summary ? { summary: preview(report.summary, 200) } : {}),
        tokens: typeof usage.total_tokens === "number" ? usage.total_tokens : 0,
        toolUses: typeof usage.tool_uses === "number" ? usage.tool_uses : 0,
        durationMs: typeof usage.duration_ms === "number" ? usage.duration_ms : 0,
      };
      const key = JSON.stringify(event);
      if (key === task.progress) return [];
      task.progress = key;
      return [event];
    };
    switch (msg.subtype) {
      case "task_started": {
        if (!id) return [];
        const task = track(id, preview(msg.description ?? "", 100), taskTypeOf(msg.task_type), msg.tool_use_id);
        return msg.is_backgrounded === true ? show(id, task) : [];
      }
      case "task_progress":
        return id ? progress(id, msg) : [];
      case "task_updated": {
        if (!id) return [];
        const patch = (msg.patch ?? {}) as Json;
        const status = taskEndOf(patch.status);
        if (status) return end(id, status, typeof patch.error === "string" ? preview(patch.error, 2000) : "");
        if (patch.is_backgrounded === true) {
          const task = track(id, preview(patch.description ?? "", 100), null, undefined);
          return show(id, task);
        }
        return [];
      }
      case "task_notification": {
        if (!id) return [];
        const summary = typeof msg.summary === "string" ? msg.summary.slice(0, 4000) : "";
        return [...(msg.usage ? progress(id, msg) : []), ...end(id, taskEndOf(msg.status), summary)];
      }
      case "background_tasks_changed": {
        // The whole list of what runs in the background now.
        if (!Array.isArray(msg.tasks)) return [];
        const now = new Map<string, Json>();
        for (const t of msg.tasks as Json[]) if (typeof t?.task_id === "string") now.set(t.task_id, t);
        const events: StreamEvent[] = [];
        for (const [taskId, task] of [...this.tasks]) {
          if (task.shown && !task.ended && !now.has(taskId)) events.push(...end(taskId, null, ""));
        }
        for (const [taskId, t] of now) {
          const task = track(taskId, preview(t.description ?? "", 100), taskTypeOf(t.task_type), undefined);
          events.push(...show(taskId, task));
        }
        return events;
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
