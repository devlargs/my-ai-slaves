import type { StreamEvent } from "@my-ai-slaves/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BACKGROUND_ITEMS_CAP, type LiveState, RAW_CAP, appendRaw, applyEvent, backgroundElapsed, emptyLive, replaceRaw } from "@/lib/store";

function reduce(events: StreamEvent[]): LiveState {
  const live = emptyLive();
  for (const e of events) applyEvent(live, e);
  return live;
}

describe("live output reduction", () => {
  it("keeps what runs in the background, compaction and the end of the agent's turn", () => {
    const live = reduce([
      { kind: "background", id: "a", description: "one", done: false },
      { kind: "background", id: "b", description: "two", done: false },
      { kind: "background", id: "a", description: "one", done: true },
      { kind: "compacting", on: true },
      { kind: "turn-end" },
    ]);
    expect(live.background.map((b) => [b.id, b.status])).toEqual([["a", "completed"], ["b", "running"]]);
    expect(live.turnEnded).toBe(true);
    expect(live.compacting).toBe(false);
    // A background task's result starts the agent again.
    applyEvent(live, { kind: "text-delta", text: "Chunk b is in" });
    expect(live.turnEnded).toBe(false);
  });

  describe("background tasks", () => {
    afterEach(() => vi.useRealTimers());
    const user = { kind: "user" as const, text: "go", reply: false, attachments: [], prompts: [] };
    const run: StreamEvent[] = [
      user,
      { kind: "background", id: "a1", description: "Find bugs", done: false, taskType: "agent" },
      { kind: "background", id: "b1", description: "npm run dev", done: false, taskType: "command" },
      { kind: "background-activity", id: "a1", event: { kind: "message", text: "Looking" } },
      { kind: "background-activity", id: "a1", event: { kind: "tool-start", callId: "g1", tool: "Grep", summary: "TODO" } },
      { kind: "background-progress", id: "a1", lastTool: "Grep", tokens: 12400, toolUses: 7, durationMs: 5000 },
      { kind: "background-activity", id: "a1", event: { kind: "tool-end", callId: "g1", ok: true, summary: "a.ts:1" } },
      { kind: "background", id: "a1", description: "Find bugs", done: true, taskType: "agent", status: "completed", summary: "Found 2 bugs" },
    ];

    it("keeps each one's kind, progress, own messages and tool calls, and how it ended", () => {
      vi.useFakeTimers({ now: 1_000_000 });
      const live = reduce(run);
      const [a1, b1] = live.background;
      expect(a1).toMatchObject({ kind: "agent", status: "completed", summary: "Found 2 bugs", startedAt: 1_000_000, endedAt: 1_000_000 });
      expect(a1?.progress).toEqual({ lastTool: "Grep", tokens: 12400, toolUses: 7, durationMs: 5000, at: 1_000_000 });
      expect(a1?.items).toEqual([
        { type: "message", text: "Looking" },
        { type: "tool", callId: "g1", tool: "Grep", summary: "TODO", ok: true, result: "a.ts:1" },
      ]);
      expect(b1).toMatchObject({ kind: "command", status: "running", items: [] });
      // Its subagent's steps aren't in the main output.
      expect(live.items).toEqual([{ type: "user", text: "go", reply: false, attachments: [], prompts: [], skills: undefined }]);
      expect(backgroundElapsed(a1!, 2_000_000)).toBe(5000);
    });

    it("a replay of the same events gives the same state", () => {
      vi.useFakeTimers({ now: 1_000_000 });
      expect(reduce(run)).toEqual(reduce(run));
    });

    it("marks what still runs stopped when the run ends, and clears them when the next prompt starts", () => {
      vi.useFakeTimers({ now: 1_000_000 });
      const live = reduce([...run, { kind: "run-end", at: "2026-01-01T00:06:00.000Z" }]);
      expect(live.background.map((b) => [b.id, b.status])).toEqual([["a1", "completed"], ["b1", "stopped"]]);
      applyEvent(live, { ...user, reply: true });
      expect(live.background).toEqual([]);
    });

    it("keeps the newest 300 steps of a busy one, counting the rest", () => {
      const live = reduce([
        { kind: "background", id: "a1", description: "Busy", done: false, taskType: "agent" },
        ...Array.from({ length: 320 }, (_, i): StreamEvent => ({ kind: "background-activity", id: "a1", event: { kind: "message", text: `m${i}` } })),
      ]);
      const a1 = live.background[0];
      expect(a1?.items).toHaveLength(BACKGROUND_ITEMS_CAP);
      expect(a1?.items[0]).toEqual({ type: "message", text: "m20" });
      expect(a1?.dropped).toBe(20);
    });
  });

  it("times each prompt from its run's start to its end", () => {
    const user = { kind: "user" as const, reply: false, attachments: [], prompts: [] };
    const live = reduce([
      { ...user, text: "first", at: "2026-01-01T00:00:00.000Z" },
      { kind: "message", text: "done" },
      { kind: "run-end", at: "2026-01-01T00:03:00.000Z" },
      { ...user, text: "again", reply: true, at: "2026-01-01T00:05:00.000Z" },
    ]);
    const prompts = live.items.filter((i) => i.type === "user");
    expect(prompts.map((p) => [p.at, p.endedAt])).toEqual([
      [Date.parse("2026-01-01T00:00:00.000Z"), Date.parse("2026-01-01T00:03:00.000Z")],
      [Date.parse("2026-01-01T00:05:00.000Z"), undefined],
    ]);
    // The running one counts the CLI's silence from its start; an ended run has none.
    expect(live.lastOutputAt).toBe(Date.parse("2026-01-01T00:05:00.000Z"));
    applyEvent(live, { kind: "run-end", at: "2026-01-01T00:06:00.000Z" });
    expect(live.lastOutputAt).toBeNull();
  });

  it("accumulates text deltas and replaces them with the complete message", () => {
    const live = reduce([
      { kind: "text-delta", text: "Hel" },
      { kind: "text-delta", text: "lo" },
    ]);
    expect(live.streaming).toBe("Hello");
    expect(live.items).toEqual([]);
    applyEvent(live, { kind: "message", text: "Hello!" });
    expect(live.streaming).toBe("");
    expect(live.items).toEqual([{ type: "message", text: "Hello!" }]);
  });

  it("flushes streamed text when a tool starts, and fills in the tool when it ends", () => {
    const live = reduce([
      { kind: "text-delta", text: "Reading" },
      { kind: "tool-start", callId: "t1", tool: "Read", summary: "a.ts" },
      { kind: "tool-start", callId: "t2", tool: "Bash", summary: "ls" },
      { kind: "tool-end", callId: "t1", ok: true, summary: "" },
      { kind: "tool-end", callId: "t2", ok: false, summary: "exit 1" },
      { kind: "tool-end", callId: "unknown", ok: true, summary: "ignored" },
    ]);
    expect(live.items).toEqual([
      { type: "message", text: "Reading" },
      { type: "tool", callId: "t1", tool: "Read", summary: "a.ts", ok: true, result: null },
      { type: "tool", callId: "t2", tool: "Bash", summary: "ls", ok: false, result: "exit 1" },
    ]);
  });

  it("drops whitespace-only streamed text instead of keeping an empty message", () => {
    const live = reduce([
      { kind: "text-delta", text: "  \n" },
      { kind: "tool-start", callId: "t", tool: "Read", summary: "" },
    ]);
    expect(live.items.map((i) => i.type)).toEqual(["tool"]);
  });

  it("records init, file edits, warnings and what the user sent", () => {
    const live = reduce([
      { kind: "user", text: "do it", reply: false, attachments: [], prompts: ["global"] },
      { kind: "init", sessionId: "s", model: "m", permissionMode: "default" },
      { kind: "file-edit", path: "src/a.ts" },
      { kind: "warning", text: "careful" },
      { kind: "text-delta", text: "half" },
      { kind: "user", text: "reply", reply: true, attachments: [], prompts: [] },
    ]);
    expect(live.items).toEqual([
      { type: "user", text: "do it", reply: false, attachments: [], prompts: ["global"] },
      { type: "init", model: "m", permissionMode: "default", sessionId: "s" },
      { type: "file-edit", path: "src/a.ts" },
      { type: "warning", text: "careful" },
      { type: "message", text: "half" },
      { type: "user", text: "reply", reply: true, attachments: [], prompts: [] },
    ]);
  });

  it("keeps a tool's whole input and output for the full view", () => {
    const live = reduce([
      { kind: "tool-start", callId: "t", tool: "Bash", summary: "long…", detail: "long command\nline 2" },
      { kind: "tool-end", callId: "t", ok: true, summary: "out…", output: "out\nmore" },
    ]);
    expect(live.items[0]).toMatchObject({ detail: "long command\nline 2", output: "out\nmore", result: "out…", ok: true });
  });

  it("replaces a finished tool's item instead of mutating it, so memoized rows re-render", () => {
    const live = reduce([{ kind: "tool-start", callId: "t", tool: "Read", summary: "" }]);
    const before = live.items[0];
    applyEvent(live, { kind: "tool-end", callId: "t", ok: true, summary: "done" });
    expect(live.items[0]).not.toBe(before);
    expect(before).toMatchObject({ ok: null });
  });
});

describe("raw lines", () => {
  const lines = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ src: "stdout" as const, line: `l${from + i}` }));
  // A row's key is rawStart + its index: it must name the same line before and after a flush.
  const keyed = (live: LiveState) => new Map(live.raw.map((r, i) => [live.rawStart + i, r]));

  it("keeps each line's sequence number through the cap", () => {
    const live = emptyLive();
    appendRaw(live, lines(0, RAW_CAP));
    expect(live.rawStart).toBe(0);
    const before = keyed(live);
    appendRaw(live, lines(RAW_CAP, 7));
    expect(live.raw).toHaveLength(RAW_CAP);
    expect(live.rawStart).toBe(7);
    expect(live.raw[0]?.line).toBe("l7");
    for (const [key, line] of keyed(live)) {
      if (before.has(key)) expect(line).toBe(before.get(key));
    }
    expect(keyed(live).get(RAW_CAP + 6)?.line).toBe(`l${RAW_CAP + 6}`);
  });

  it("numbers a replay after the lines it replaces", () => {
    const live = emptyLive();
    appendRaw(live, lines(0, 3));
    replaceRaw(live, lines(0, RAW_CAP + 2));
    expect(live.raw).toHaveLength(RAW_CAP);
    expect(live.raw[0]?.line).toBe("l2");
    expect(live.rawStart).toBe(5);
  });
});
