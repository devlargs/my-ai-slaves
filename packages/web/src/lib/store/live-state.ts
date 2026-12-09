import type { BackgroundActivity, RawLine, StreamEvent } from "@my-ai-slaves/shared";
import { BACKGROUND_ITEMS_CAP, type BackgroundTask, type LiveItem, type LiveState, RAW_CAP } from "./live-state.types";

/** How long a background task ran, or has run so far (ms): the CLI's own count when it gave one. */
export function backgroundElapsed(task: BackgroundTask, now: number): number {
  const end = task.endedAt ?? now;
  if (task.progress) return task.progress.durationMs + Math.max(0, end - task.progress.at);
  return Math.max(0, end - task.startedAt);
}

/** Appends raw lines, keeping the last RAW_CAP; lines that stay keep their sequence numbers. */
export function appendRaw(live: LiveState, adds: RawLine[]): void {
  const all = live.raw.concat(adds);
  const dropped = Math.max(0, all.length - RAW_CAP);
  live.raw = dropped > 0 ? all.slice(dropped) : all;
  live.rawStart += dropped;
}

/** Replaces the raw lines with a replay (the last RAW_CAP of them), numbered after the ones it replaces. */
export function replaceRaw(live: LiveState, raw: RawLine[]): void {
  const dropped = Math.max(0, raw.length - RAW_CAP);
  live.rawStart += live.raw.length + dropped;
  live.raw = dropped > 0 ? raw.slice(dropped) : raw;
}

/** Applies a message or tool call to a list of rows (a tool's end replaces its start's row). */
function applyActivity(items: LiveItem[], event: BackgroundActivity): void {
  switch (event.kind) {
    case "message":
      items.push({ type: "message", text: event.text });
      break;
    case "tool-start":
      items.push({
        type: "tool",
        callId: event.callId,
        tool: event.tool,
        summary: event.summary,
        ok: null,
        result: null,
        ...(event.detail ? { detail: event.detail } : {}),
      });
      break;
    case "tool-end": {
      const index = items.findLastIndex((i) => i.type === "tool" && i.callId === event.callId);
      const item = items[index];
      if (item && item.type === "tool") {
        items[index] = { ...item, ok: event.ok, result: event.summary || null, ...(event.output ? { output: event.output } : {}) };
      }
      break;
    }
  }
}

/** Replaces background task `id` with `change(it)` (never changed in place: drafts share it with the shown state). */
function updateBackground(live: LiveState, id: string, change: (task: BackgroundTask) => BackgroundTask): void {
  const index = live.background.findIndex((b) => b.id === id);
  const task = live.background[index];
  if (!task) return;
  const next = live.background.slice();
  next[index] = change(task);
  live.background = next;
}

/**
 * Applies one event to a task's live state in place. Callers pass a draft whose `items` array is
 * already their own copy (one copy per flush, not one per event: a replay can hold thousands of events).
 */
export function applyEvent(live: LiveState, event: StreamEvent): void {
  const items = live.items;
  const flushStreaming = () => {
    if (live.streaming.trim()) items.push({ type: "message", text: live.streaming });
    live.streaming = "";
  };
  // Anything the agent does after its turn ended starts a new one (a background task's result came in).
  if (event.kind === "text-delta" || event.kind === "message" || event.kind === "tool-start" || event.kind === "user") {
    live.turnEnded = false;
  }
  switch (event.kind) {
    case "text-delta":
      live.streaming += event.text;
      break;
    case "message":
      live.streaming = "";
      items.push({ type: "message", text: event.text });
      break;
    case "tool-start":
      flushStreaming();
      applyActivity(items, event);
      break;
    case "tool-end":
      applyActivity(items, event);
      break;
    case "file-edit":
      items.push({ type: "file-edit", path: event.path });
      break;
    case "warning":
      items.push({ type: "warning", text: event.text });
      break;
    case "background": {
      const now = Date.now();
      if (event.done) {
        // It left the CLI's background list with no word on how it ended: it's done.
        updateBackground(live, event.id, (task) => ({
          ...task,
          status: event.status ?? (task.status === "running" ? "completed" : task.status),
          endedAt: task.endedAt ?? now,
          ...(event.summary ? { summary: event.summary } : {}),
        }));
      } else if (live.background.some((b) => b.id === event.id)) {
        updateBackground(live, event.id, (task) => ({ ...task, description: event.description, status: "running", endedAt: undefined }));
      } else {
        live.background = [
          ...live.background,
          { id: event.id, description: event.description, kind: event.taskType ?? "other", status: "running", startedAt: now, items: [], dropped: 0 },
        ];
      }
      break;
    }
    case "background-progress": {
      const { kind: _kind, id, ...report } = event;
      updateBackground(live, id, (task) => ({ ...task, progress: { ...report, at: Date.now() } }));
      break;
    }
    case "background-activity":
      updateBackground(live, event.id, (task) => {
        const next = task.items.slice();
        applyActivity(next, event.event);
        const over = Math.max(0, next.length - BACKGROUND_ITEMS_CAP);
        return { ...task, items: over > 0 ? next.slice(over) : next, dropped: task.dropped + over };
      });
      break;
    case "compacting":
      live.compacting = event.on;
      break;
    case "turn-end":
      flushStreaming();
      live.turnEnded = true;
      live.compacting = false;
      break;
    case "user":
      flushStreaming();
      items.push({
        type: "user",
        text: event.text,
        reply: event.reply,
        attachments: event.attachments,
        prompts: event.prompts,
        skills: event.skills,
        ...(event.at ? { at: Date.parse(event.at) } : {}),
      });
      // Its run just started: the CLI's silence is counted from here.
      if (event.at) live.lastOutputAt = Date.parse(event.at);
      // The previous run's background tasks are over and done with.
      live.background = [];
      break;
    case "run-end": {
      flushStreaming();
      live.lastOutputAt = null;
      // The CLI has ended: nothing it started runs any more (what still did was stopped with it).
      if (live.background.some((b) => b.status === "running")) {
        const now = Date.now();
        live.background = live.background.map((b) => (b.status === "running" ? { ...b, status: "stopped", endedAt: b.endedAt ?? now } : b));
      }
      live.compacting = false;
      live.turnEnded = false;
      const index = items.findLastIndex((i) => i.type === "user");
      const item = items[index];
      if (item?.type === "user" && item.endedAt === undefined) items[index] = { ...item, endedAt: Date.parse(event.at) };
      break;
    }
    case "init":
      items.push({ type: "init", model: event.model, permissionMode: event.permissionMode, sessionId: event.sessionId });
      break;
  }
}
