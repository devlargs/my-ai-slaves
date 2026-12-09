import type { RawLine, ServerMessage } from "@my-ai-slaves/shared";
import { isWindowActive, onWindowActive } from "../window-active";
import { appendRaw, applyEvent, replaceRaw } from "./live-state";
import { emptyLive, type LiveState } from "./live-state.types";
import { getState, setState } from "./state";

// A running task sends a message for every token and tool call, many a second. Re-rendering the
// live output for each one would keep the main thread busy, so live messages are queued and applied
// together, at most once every LIVE_FLUSH_MS, and the live view renders them as a transition
// (useStoreTransition) that yields to typing and clicks.
type LiveMessage = Extract<
  ServerMessage,
  { type: "task.replay" | "task.event" | "task.raw-replay" | "task.raw" | "task.status" | "task.pulse" }
>;
const LIVE_FLUSH_MS = 100;
// While the window isn't the active one (another app in front, or minimized): once a second is
// plenty, and every flush costs a render, a layout and a paint.
const LIVE_FLUSH_INACTIVE_MS = 1000;
let pendingLive: LiveMessage[] = [];
let liveTimer: ReturnType<typeof setTimeout> | null = null;
/** Tasks whose view is open. Only these keep live output in memory (task.status goes to every queue view). */
const liveTasks = new Set<string>();
/** Tasks whose "Raw output" view is open. Only these are sent, and keep, the CLI's raw lines. */
const rawTasks = new Set<string>();

/** A task's view opened: keep its live output from now on. */
export function keepLive(taskId: string): void {
  liveTasks.add(taskId);
}

/** A task's raw view opened: keep its raw lines from now on. */
export function keepRaw(taskId: string): void {
  rawTasks.add(taskId);
}

export function queueLive(msg: LiveMessage) {
  if (!liveTasks.has(msg.taskId)) return;
  if ((msg.type === "task.raw" || msg.type === "task.raw-replay") && !rawTasks.has(msg.taskId)) return;
  pendingLive.push(msg);
  // A timer, not requestAnimationFrame: that one stops while the window is hidden and the queue would pile up.
  liveTimer ??= setTimeout(flushLive, isWindowActive() ? LIVE_FLUSH_MS : LIVE_FLUSH_INACTIVE_MS);
}

// Back in the window: show what arrived meanwhile at once, not up to a second later.
onWindowActive((active) => {
  if (!active || liveTimer === null) return;
  clearTimeout(liveTimer);
  flushLive();
});

function flushLive() {
  liveTimer = null;
  const batch = pendingLive.filter((msg) => liveTasks.has(msg.taskId));
  pendingLive = [];
  if (batch.length === 0) return;
  const live = { ...getState().live };
  // Each task touched by this batch gets one draft (with its own copy of items), mutated by every
  // message for it, so a burst of tokens doesn't copy the whole item list once per token.
  const drafts = new Map<string, LiveState>();
  const draft = (taskId: string): LiveState => {
    let d = drafts.get(taskId);
    if (!d) {
      const current = live[taskId] ?? emptyLive();
      d = { ...current, items: current.items.slice() };
      drafts.set(taskId, d);
      live[taskId] = d;
    }
    return d;
  };
  // Raw lines are collected per task and appended with one copy, after the other changes.
  const rawAdds = new Map<string, RawLine[]>();
  const flushRaw = (taskId: string) => {
    const adds = rawAdds.get(taskId);
    if (!adds) return;
    rawAdds.delete(taskId);
    appendRaw(draft(taskId), adds);
  };
  for (const msg of batch) {
    const id = msg.taskId;
    switch (msg.type) {
      case "task.replay": {
        // Everything streamed so far, again (the view just opened, or the socket reconnected).
        // Raw lines have their own replay, so the ones already here stay.
        flushRaw(id);
        const next: LiveState = { ...emptyLive(), raw: live[id]?.raw ?? [], rawStart: live[id]?.rawStart ?? 0 };
        for (const e of msg.events) applyEvent(next, e);
        next.lastOutputAt = msg.lastOutputAt ?? null;
        drafts.set(id, next);
        live[id] = next;
        break;
      }
      case "task.raw-replay":
        rawAdds.delete(id);
        replaceRaw(draft(id), msg.raw);
        break;
      case "task.event":
        flushRaw(id); // keep raw lines and events in arrival order
        applyEvent(draft(id), msg.event);
        break;
      case "task.raw": {
        const adds = rawAdds.get(id);
        if (adds) adds.push(msg.raw);
        else rawAdds.set(id, [msg.raw]);
        break;
      }
      case "task.status":
        draft(id).lastStatus = { status: msg.status, detail: msg.detail };
        break;
      case "task.pulse":
        draft(id).lastOutputAt = msg.at;
        break;
    }
  }
  for (const id of [...rawAdds.keys()]) flushRaw(id);
  // Unchanged items keep their array, so views selecting them don't re-render for a status or raw line.
  for (const [id, d] of drafts) {
    const before = getState().live[id];
    if (before && d.items.length === before.items.length && d.items.every((item, i) => item === before.items[i])) {
      d.items = before.items;
    }
  }
  setState({ live });
}

/** A task's view closed: forget its output (re-sent as a replay when it opens again). */
export function dropLive(taskId: string) {
  liveTasks.delete(taskId);
  if (!(taskId in getState().live)) return;
  const live = { ...getState().live };
  delete live[taskId];
  setState({ live });
}

/** The server closed a task's view (its repo was hidden): its output is cleared and the view says why. */
export function closeLive(taskId: string) {
  if (!liveTasks.has(taskId)) return;
  pendingLive = pendingLive.filter((msg) => msg.taskId !== taskId);
  setState({ live: { ...getState().live, [taskId]: { ...emptyLive(), closed: true } } });
}

/** A task's raw view closed: forget its raw lines (thousands of long strings). */
export function dropRaw(taskId: string) {
  rawTasks.delete(taskId);
  const current = getState().live[taskId];
  if (!current || current.raw.length === 0) return;
  setState({ live: { ...getState().live, [taskId]: { ...current, raw: [] } } });
}
