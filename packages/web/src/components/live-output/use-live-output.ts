import { type RefObject, useEffect, useState } from "react";
import { useStickToBottom } from "@/lib/stick-to-bottom";
import { type LiveItem, type LiveState, useStoreTransition, ws } from "@/lib/store";
import { storageGet, storageSet } from "@/lib/utils";
import { FULL_VIEW_KEY, ITEM_WINDOW, RAW_WINDOW } from "./live-output.types";
import { lastWindow, turnState } from "./live-output.utils";

const NO_ITEMS: LiveItem[] = [];
const NO_RAW: LiveState["raw"] = [];
const NO_BACKGROUND: LiveState["background"] = [];

export interface LiveOutputState {
  raw: boolean;
  setRaw: (on: boolean) => void;
  full: boolean;
  setFull: (on: boolean) => void;
  fullScreen: boolean;
  toggleFullScreen: () => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  items: LiveItem[];
  streaming: string;
  rawLines: LiveState["raw"];
  rawStart: number;
  closed: boolean;
  lastOutputAt: number | null;
  background: LiveState["background"];
  compacting: boolean;
  turnEnded: boolean;
  hiddenItems: number;
  shownItems: LiveItem[];
  hiddenRaw: number;
  shownRaw: LiveState["raw"];
  working: boolean;
  current: LiveItem | undefined;
  currentPrompt: number;
  /** Load `step` more earlier rows (after letting go of the bottom). */
  moreItems: (step: number) => void;
  moreRaw: (step: number) => void;
}

/** A task's live output: what the store has for it, the view's switches, and what's shown of it. */
export function useLiveOutput(taskId: string, running: boolean): LiveOutputState {
  const [raw, setRaw] = useState(false);
  const [full, setFullState] = useState(() => storageGet(FULL_VIEW_KEY) === "1");
  const setFull = (on: boolean) => {
    setFullState(on);
    storageSet(FULL_VIEW_KEY, on ? "1" : "0");
  };
  // Full screen: the same panel restyled to fill the window, so nothing re-mounts (scroll, rows and
  // the raw subscription stay). Not remembered: another task opens in the pane.
  const [fullScreen, setFullScreen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: leave full screen when the task changes
  useEffect(() => setFullScreen(false), [taskId]);
  useEffect(() => {
    if (!fullScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setFullScreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullScreen]);
  const [itemLimit, setItemLimit] = useState(ITEM_WINDOW);
  const [rawLimit, setRawLimit] = useState(RAW_WINDOW);
  // The CLI's raw lines are most of what a run sends, and only this view shows them: they are
  // asked for (and kept in memory) only while it's switched on.
  useEffect(() => (raw ? ws.subscribeTaskRaw(taskId) : undefined), [raw, taskId]);
  // Rendered as transitions: typing and clicks go first.
  const items = useStoreTransition((s) => s.live[taskId]?.items ?? NO_ITEMS, [taskId]);
  const streaming = useStoreTransition((s) => s.live[taskId]?.streaming ?? "", [taskId]);
  const rawLines = useStoreTransition((s) => (raw ? (s.live[taskId]?.raw ?? NO_RAW) : NO_RAW), [taskId, raw]);
  const rawStart = useStoreTransition((s) => s.live[taskId]?.rawStart ?? 0, [taskId]);
  const closed = useStoreTransition((s) => s.live[taskId]?.closed === true, [taskId]);
  const lastOutputAt = useStoreTransition((s) => s.live[taskId]?.lastOutputAt ?? null, [taskId]);
  const background = useStoreTransition((s) => s.live[taskId]?.background ?? NO_BACKGROUND, [taskId]);
  const compacting = useStoreTransition((s) => s.live[taskId]?.compacting === true, [taskId]);
  const turnEnded = useStoreTransition((s) => s.live[taskId]?.turnEnded === true, [taskId]);
  // Follows the output as it streams, unless you scroll up; scrolling back down follows again.
  const { ref: scrollRef, pin, release } = useStickToBottom<HTMLDivElement>(taskId);

  const itemCount = items.length;
  const rawCount = rawLines.length;
  const streamingLength = streaming.length;
  const { hidden: hiddenItems, shown: shownItems } = lastWindow(items, itemLimit);
  const { hidden: hiddenRaw, shown: shownRaw } = lastWindow(rawLines, rawLimit);
  const { working, current, currentPrompt } = turnState(items, running, streaming);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when content grows or the panel resizes
  useEffect(() => pin(), [itemCount, rawCount, streamingLength, raw, full, fullScreen]);

  return {
    raw,
    setRaw,
    full,
    setFull,
    fullScreen,
    toggleFullScreen: () => setFullScreen((on) => !on),
    scrollRef,
    items,
    streaming,
    rawLines,
    rawStart,
    closed,
    lastOutputAt,
    background,
    compacting,
    turnEnded,
    hiddenItems,
    shownItems,
    hiddenRaw,
    shownRaw,
    working,
    current,
    currentPrompt,
    moreItems: (step) => {
      release();
      setItemLimit((n) => n + step);
    },
    moreRaw: (step) => {
      release();
      setRawLimit((n) => n + step);
    },
  };
}
