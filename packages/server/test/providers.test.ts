import { formatLocalIso } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { detectClaudeLimit, detectClaudeLoggedOut } from "../src/providers/claude-code/detect-limit";
import { ClaudeStreamParser } from "../src/providers/claude-code/parse-stream";
import { detectCursorLimit } from "../src/providers/cursor-agent/detect-limit";
import { CursorStreamParser } from "../src/providers/cursor-agent/parse-stream";
import { parseResetTime } from "../src/providers/reset-time";

const ok = { code: 0, signal: null, spawnError: null };
const exit1 = { code: 1, signal: null, spawnError: null };
const lines = (parser: { onLine(l: string): unknown[] }, objs: object[]) =>
  objs.flatMap((o) => parser.onLine(JSON.stringify(o)));

describe("parseResetTime (local time, Asia/Manila in tests)", () => {
  const now = new Date("2026-11-18T10:00:00+08:00"); // Wednesday
  it("later today", () => {
    expect(parseResetTime("You've hit your session limit · resets 3:45pm", now)).toBe("2026-11-18T15:45:00+08:00");
  });
  it("earlier time means tomorrow", () => {
    expect(parseResetTime("resets 9am", now)).toBe("2026-11-19T09:00:00+08:00");
  });
  it("weekday", () => {
    expect(parseResetTime("You've hit your weekly limit · resets Mon 12:00am", now)).toBe("2026-11-23T00:00:00+08:00");
  });
  it("no time", () => {
    expect(parseResetTime("something else", now)).toBeNull();
  });
});

describe("Claude limit detection", () => {
  const now = new Date("2026-11-18T10:00:00+08:00");
  const facts = { rateLimitRejected: null, assistantErrors: [], result: null, stderrTail: "", agentOutput: false };

  it("uses resetsAt from rate_limit_event (seconds)", () => {
    const limit = detectClaudeLimit({ ...facts, rateLimitRejected: { resetsAt: 1795500000 } }, now);
    expect(limit?.resetsAt).toBe(formatLocalIso(new Date(1795500000 * 1000)));
    // milliseconds are accepted too
    expect(detectClaudeLimit({ ...facts, rateLimitRejected: { resetsAt: 1795500000000 } }, now)?.resetsAt).toBe(limit?.resetsAt);
  });
  it("detects the 'hit your limit' text and parses its reset time", () => {
    const limit = detectClaudeLimit(
      { ...facts, result: { is_error: true, result: "You've hit your weekly limit · resets Mon 12:00am" } },
      now,
    );
    expect(limit).toEqual({ resetsAt: "2026-11-23T00:00:00+08:00", reason: "You've hit your weekly limit · resets Mon 12:00am" });
  });
  it("429 without text → limit with unknown reset", () => {
    expect(detectClaudeLimit({ ...facts, result: { is_error: true, api_error_status: 429 } }, now)?.resetsAt).toBeNull();
  });
  it("limit / login text counts only at the start of a CLI line, and only when the agent wrote nothing", () => {
    const text = (result: string, agentOutput = false) => ({ ...facts, agentOutput, result: { is_error: true, result } });
    expect(detectClaudeLimit(text("Fixed the usage limit banner, but tests fail"), now)).toBeNull();
    expect(detectClaudeLimit(text("API Error: You've hit your session limit · resets 3:45pm"), now)?.reason).toBe(
      "API Error: You've hit your session limit · resets 3:45pm",
    );
    expect(detectClaudeLimit(text("You've hit your session limit · resets 3:45pm", true), now)).toBeNull();
    expect(detectClaudeLoggedOut(text("The handler now returns 401 when the key says Invalid API key"))).toBeNull();
    expect(detectClaudeLoggedOut(text("Invalid API key · Please run /login"))).toBe("Invalid API key");
    expect(detectClaudeLoggedOut(text("Invalid API key · Please run /login", true))).toBeNull();
    // Structured signals win either way.
    expect(detectClaudeLimit({ ...text("x", true), rateLimitRejected: {} }, now)).not.toBeNull();
    expect(detectClaudeLoggedOut({ ...text("x", true), assistantErrors: ["authentication_failed"] })).not.toBeNull();
  });
  it("529 overloaded is not a limit", () => {
    expect(detectClaudeLimit({ ...facts, assistantErrors: ["server_error"], result: { is_error: true, api_error_status: 529 } }, now)).toBeNull();
  });
});

describe("ClaudeStreamParser", () => {
  it("normalizes a successful run", () => {
    const p = new ClaudeStreamParser("auto");
    const events = lines(p, [
      { type: "system", subtype: "init", session_id: "s1", model: "m", permissionMode: "auto" },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } }, parent_tool_use_id: null },
      { type: "assistant", message: { content: [{ type: "text", text: "Hi there" }, { type: "tool_use", id: "t1", name: "Edit", input: { file_path: "/x/a.ts" } }] }, parent_tool_use_id: null },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: false, content: "ok" }] }, parent_tool_use_id: null },
      { type: "assistant", message: { content: [{ type: "text", text: "subagent chatter" }] }, parent_tool_use_id: "t9" },
      { type: "result", subtype: "success", is_error: false, result: "Done", total_cost_usd: 0.5, session_id: "s1" },
    ]);
    expect(events.map((e: any) => e.kind)).toEqual(["init", "text-delta", "message", "tool-start", "file-edit", "tool-end", "turn-end"]);
    expect(p.finish(ok, "")).toEqual({ outcome: "success", sessionId: "s1", resultText: "Done", costUsd: 0.5 });
  });

  it("says what the CLI runs in the background and when it's compacting, so a quiet run isn't a mystery", () => {
    const p = new ClaudeStreamParser("auto");
    const sys = (fields: Record<string, unknown>) => ({ type: "system", session_id: "s1", uuid: "u", ...fields });
    const events = lines(p, [
      sys({ subtype: "task_started", task_id: "a1", description: "Mine chunk 00", is_backgrounded: true }),
      // A foreground subagent is its open tool call: not listed, until it's sent to the background.
      sys({ subtype: "task_started", task_id: "a2", description: "Explore repo" }),
      sys({ subtype: "task_updated", task_id: "a2", patch: { is_backgrounded: true } }),
      sys({ subtype: "task_started", task_id: "a3", description: "Quick look" }),
      sys({ subtype: "task_notification", task_id: "a3", status: "completed", output_file: "", summary: "" }),
      sys({ subtype: "task_notification", task_id: "a1", status: "completed", output_file: "", summary: "" }),
      sys({ subtype: "task_updated", task_id: "a2", patch: { status: "killed" } }),
      // The full list: a3's bash is new, nothing to end.
      sys({ subtype: "background_tasks_changed", tasks: [{ task_id: "b1", task_type: "local_bash", description: "npm run dev" }] }),
      sys({ subtype: "background_tasks_changed", tasks: [] }),
      sys({ subtype: "status", status: "compacting" }),
      sys({ subtype: "status", status: null }),
    ]);
    expect(events).toEqual([
      { kind: "background", id: "a1", description: "Mine chunk 00", done: false },
      { kind: "background", id: "a2", description: "Explore repo", done: false },
      { kind: "background", id: "a1", description: "Mine chunk 00", done: true },
      { kind: "background", id: "a2", description: "Explore repo", done: true },
      { kind: "background", id: "b1", description: "npm run dev", done: false },
      { kind: "background", id: "b1", description: "npm run dev", done: true },
      { kind: "compacting", on: true },
      { kind: "compacting", on: false },
    ]);
  });

  it("keeps a tool's whole command and output for the full view, only when longer than the preview", () => {
    const p = new ClaudeStreamParser("auto");
    const command = `for r in 1 2 3; do\n  echo "== $r"; ${"x".repeat(200)}\ndone`;
    const output = Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n");
    const events = lines(p, [
      { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command } }, { type: "tool_use", id: "t2", name: "Read", input: { file_path: "a.ts" } }] }, parent_tool_use_id: null },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: false, content: output }, { type: "tool_result", tool_use_id: "t2", is_error: false, content: "ok" }] }, parent_tool_use_id: null },
    ]);
    expect(events[0]).toMatchObject({ kind: "tool-start", detail: command });
    expect((events[0] as any).summary.length).toBeLessThanOrEqual(140);
    expect(events[1]).not.toHaveProperty("detail");
    expect(events[2]).toMatchObject({ kind: "tool-end", output });
    expect(events[3]).not.toHaveProperty("output");
  });

  it("takes token usage from the result's modelUsage (subagents included), else its usage", () => {
    const p = new ClaudeStreamParser("auto");
    lines(p, [
      {
        type: "result", subtype: "success", is_error: false, result: "Done", total_cost_usd: 0.5, session_id: "s1",
        usage: { input_tokens: 1, output_tokens: 1 },
        modelUsage: {
          a: { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 40, costUSD: 0.3 },
          b: { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4, costUSD: 0.2 },
        },
      },
    ]);
    expect(p.usage).toEqual({ inputTokens: 11, outputTokens: 22, cacheReadTokens: 33, cacheWriteTokens: 44, costUsd: 0.5 });

    const q = new ClaudeStreamParser("auto");
    lines(q, [{ type: "result", subtype: "success", is_error: false, result: "x", usage: { input_tokens: 5, output_tokens: 6, cache_read_input_tokens: 7 } }]);
    expect(q.usage).toEqual({ inputTokens: 5, outputTokens: 6, cacheReadTokens: 7, cacheWriteTokens: 0, costUsd: null });
  });

  it("sums a stopped run's steps, counting each message id once", () => {
    const p = new ClaudeStreamParser("auto");
    const usage = { input_tokens: 100, output_tokens: 5, cache_read_input_tokens: 50, cache_creation_input_tokens: 10 };
    lines(p, [
      { type: "assistant", message: { id: "m1", usage, content: [{ type: "text", text: "a" }] }, parent_tool_use_id: null },
      { type: "assistant", message: { id: "m1", usage, content: [{ type: "tool_use", id: "t1", name: "Bash", input: {} }] }, parent_tool_use_id: null },
      { type: "assistant", message: { id: "m2", usage, content: [] }, parent_tool_use_id: "t1" },
    ]);
    expect(p.usage).toEqual({ inputTokens: 200, outputTokens: 10, cacheReadTokens: 100, cacheWriteTokens: 20, costUsd: null });
    expect(new ClaudeStreamParser("auto").usage).toBeNull();
  });

  it("warns when auto mode silently fell back", () => {
    const p = new ClaudeStreamParser("auto");
    const events = lines(p, [{ type: "system", subtype: "init", session_id: "s", model: "m", permissionMode: "default" }]);
    expect(events.map((e: any) => e.kind)).toEqual(["init", "warning"]);
  });

  it("reports logged out", () => {
    const p = new ClaudeStreamParser("auto");
    lines(p, [{ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" }]);
    expect(p.finish(exit1, "").outcome).toBe("logged-out");
  });

  it("a run that did real work and then failed is a failure, whatever its text says", () => {
    const p = new ClaudeStreamParser("auto");
    lines(p, [
      { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "npm test" } }] }, parent_tool_use_id: null },
      { type: "result", subtype: "error_during_execution", is_error: true, result: "Not logged in · Please run /login\nYou've hit your session limit" },
    ]);
    expect(p.finish(exit1, "usage limit exceeded (429)").outcome).toBe("failed");
  });

  it("passes on the subscription's 5-hour and weekly usage, never as live output", () => {
    const now = new Date("2026-11-18T10:00:00+08:00");
    const p = new ClaudeStreamParser("auto", () => now);
    const events = lines(p, [
      {
        type: "rate_limit_event",
        rate_limit_info: {
          status: "allowed",
          unifiedWindows: { five_hour: { utilization: 0.02, resetsAt: 1795500000 }, seven_day: { utilization: 0, resetsAt: 1795900000 } },
        },
      },
      { type: "rate_limit_event", rate_limit_info: { status: "allowed", resetsAt: 1795500000 } },
    ]);
    expect(events).toEqual([
      {
        kind: "usage-limits",
        limits: {
          session: { utilization: 0.02, resetsAt: formatLocalIso(new Date(1795500000 * 1000)) },
          weekly: { utilization: 0, resetsAt: formatLocalIso(new Date(1795900000 * 1000)) },
          updatedAt: formatLocalIso(now),
        },
      },
    ]);
  });

  it("reports a limit", () => {
    const p = new ClaudeStreamParser("auto");
    lines(p, [
      { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 4102444800 } },
      { type: "result", subtype: "success", is_error: true, api_error_status: 429, result: "You've hit your session limit · resets 3:45pm" },
    ]);
    const r = p.finish(exit1, "");
    expect(r.outcome).toBe("limit");
  });
});

describe("CursorStreamParser", () => {
  it("keeps only real deltas and emits messages at tool boundaries", () => {
    const p = new CursorStreamParser([]);
    const events = lines(p, [
      { type: "system", subtype: "init", session_id: "c1", model: "M", permissionMode: "default" },
      { type: "assistant", message: { content: [{ type: "text", text: "Rea" }] }, timestamp_ms: 1 },
      { type: "assistant", message: { content: [{ type: "text", text: "ding" }] }, timestamp_ms: 2 },
      { type: "assistant", message: { content: [{ type: "text", text: "Reading" }] }, timestamp_ms: 3, model_call_id: "x" },
      { type: "tool_call", subtype: "started", call_id: "k", tool_call: { editToolCall: { args: { path: "a.ts" } } } },
      { type: "tool_call", subtype: "completed", call_id: "k", tool_call: { editToolCall: { args: { path: "a.ts" }, result: { success: { path: "a.ts" } } } } },
      { type: "assistant", message: { content: [{ type: "text", text: "Reading" }] } },
      { type: "result", subtype: "success", is_error: false, result: "Reading", session_id: "c1" },
    ]);
    expect(events.map((e: any) => (e.kind === "message" || e.kind === "text-delta" ? `${e.kind}:${e.text}` : e.kind))).toEqual([
      "init",
      "text-delta:Rea",
      "text-delta:ding",
      "message:Reading",
      "tool-start",
      "file-edit",
      "tool-end",
    ]);
    expect(p.finish(ok, "").outcome).toBe("success");
  });

  it("limit from stderr", () => {
    const p = new CursorStreamParser([]);
    expect(p.finish(exit1, "Error: You've reached your usage limit\n").outcome).toBe("limit");
  });

  it("after the agent wrote or ran something, limit / login words are its own output, not a limit", () => {
    const p = new CursorStreamParser([]);
    lines(p, [{ type: "tool_call", subtype: "started", call_id: "k", tool_call: { shellToolCall: { args: { command: "npm test" } } } }]);
    expect(p.finish(exit1, "expected 429 got 401 Unauthorized\nquota test failed\n")).toMatchObject({ outcome: "failed" });
    const q = new CursorStreamParser([]);
    lines(q, [{ type: "assistant", message: { content: [{ type: "text", text: "Looking" }] }, timestamp_ms: 1 }]);
    expect(q.finish(exit1, "Error: You've reached your usage limit\n").outcome).toBe("failed");
    expect(new CursorStreamParser([]).finish(exit1, "Error: not logged in\n").outcome).toBe("logged-out");
  });

  it("custom patterns replace the defaults", () => {
    expect(detectCursorLimit("plan exhausted", ["plan exhausted"])?.reason).toBe("plan exhausted");
    expect(detectCursorLimit("usage limit", ["plan exhausted"])).toBeNull();
  });
});
