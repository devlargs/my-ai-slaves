import type { AccountView, CloudStatus, TaskView } from "@my-ai-slaves/shared";
import { startTransition, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { forgetDraft, replyDraft } from "@/pages/queue/drafts";
import type { LiveState } from "./live-state.types";

// ── Global store ────────────────────────────────────────────────────────────

export interface AppState {
  connected: boolean;
  unauthorized: boolean;
  tasks: TaskView[];
  tasksLoaded: boolean;
  /** The whole queue is paused (nothing starts until it is resumed). */
  queuePaused: boolean;
  accounts: AccountView[];
  live: Record<string, LiveState>;
  /** Cloud sync (sidebar state, Settings card, the path alert). null until the server sends it. */
  cloud: CloudStatus | null;
}

let state: AppState = {
  connected: false,
  unauthorized: false,
  tasks: [],
  tasksLoaded: false,
  queuePaused: false,
  accounts: [],
  live: {},
  cloud: null,
};
const listeners = new Set<() => void>();

export function setState(update: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const patch = typeof update === "function" ? update(state) : update;
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

// Module-level so React doesn't unsubscribe and resubscribe on every render.
function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/**
 * Like useStore, but changes are rendered as a transition: React can pause that render to handle a
 * keystroke or click first. For views that change many times a second (live task output), so typing
 * and navigating never wait behind them. useSyncExternalStore renders are always blocking.
 */
export function useStoreTransition<T>(selector: (s: AppState) => T, deps: unknown[]): T {
  const [value, setValue] = useState(() => selector(state));
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  useEffect(() => {
    const check = () => {
      const next = selectorRef.current(state);
      startTransition(() => setValue(() => next));
    };
    check(); // pick up what changed in the selector's inputs (deps) or the store since the last render
    return subscribe(check);
    // biome-ignore lint/correctness/useExhaustiveDependencies: deps are caller-supplied
  }, deps);
  return value;
}

export function getState(): AppState {
  return state;
}

export function markUnauthorized() {
  if (!state.unauthorized) setState({ unauthorized: true });
}

export function setAccounts(accounts: AccountView[]) {
  setState({ accounts });
}

const cloudPullListeners = new Set<() => void>();
/** Called whenever changes from another machine were applied here (pages reload what they show). */
export function onCloudPulled(fn: () => void): () => void {
  cloudPullListeners.add(fn);
  return () => cloudPullListeners.delete(fn);
}

export function setCloudStatus(cloud: CloudStatus) {
  const before = state.cloud?.revision;
  setState({ cloud });
  if (before !== undefined && before !== cloud.revision) for (const fn of cloudPullListeners) fn();
}

export function setQueuePaused(queuePaused: boolean) {
  if (state.queuePaused !== queuePaused) setState({ queuePaused });
}

export function setTasks(tasks: TaskView[]) {
  // A task that left the queue (finished, discarded…) no longer has a queue reply box: drop its unsent
  // reply draft and pastes so they don't pile up in localStorage.
  const ids = new Set(tasks.map((t) => t.id));
  for (const t of state.tasks) if (!ids.has(t.id)) forgetDraft(replyDraft(t.id));
  setState({ tasks, tasksLoaded: true });
}
