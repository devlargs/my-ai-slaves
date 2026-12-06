import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CpuIcon,
  FilePenIcon,
  LibraryBigIcon,
  LoaderIcon,
  Maximize2Icon,
  Minimize2Icon,
  PaperclipIcon,
  SparklesIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { PREVIEWABLE_IMAGE_TYPES } from "@my-ai-slaves/shared";
import { memo, useEffect, useState } from "react";
import { AttachmentList } from "@/components/attachments";
import { Markdown } from "@/components/markdown";
import { SkillMark } from "@/components/skill-picker";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useStickToBottom } from "@/lib/stick-to-bottom";
import { type LiveItem, type LiveState, useStoreTransition, ws } from "@/lib/store";
import { cn, formatDuration, storageGet, storageSet } from "@/lib/utils";
import { workingReason } from "@/lib/working-reason";
import { isWindowActive, onWindowActive } from "@/lib/window-active";
import { Linkified } from "@/components/linkified";

const NO_ITEMS: LiveItem[] = [];
const NO_RAW: LiveState["raw"] = [];
const NO_BACKGROUND: LiveState["background"] = [];
/** Rows rendered at first; a long run's earlier rows load on demand, so the page stays light. */
const ITEM_WINDOW = 150;
const RAW_WINDOW = 1000;

/** What your messages are labelled in the output (a task's first message and replies). */
export interface UserLabels {
  first: string;
  reply: string;
}
const TASK_LABELS: UserLabels = { first: "Your task", reply: "Your reply" };

/** The "Full view" switch is remembered across tasks and reloads. */
const FULL_VIEW_KEY = "live-output-full-view";

export function LiveOutput({
  taskId,
  labels = TASK_LABELS,
  emptyText = "No output yet. It streams here while the task runs.",
  running = false,
}: {
  taskId: string;
  labels?: UserLabels;
  emptyText?: string;
  /** The task is running now: shows that it's still working while nothing else moves. */
  running?: boolean;
}) {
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
  const hiddenItems = Math.max(0, items.length - itemLimit);
  const hiddenRaw = Math.max(0, rawLines.length - rawLimit);
  const shownItems = hiddenItems > 0 ? items.slice(hiddenItems) : items;
  const shownRaw = hiddenRaw > 0 ? rawLines.slice(hiddenRaw) : rawLines;
  // Between tool calls (every one ticked) and before the reply streams, the agent is still thinking:
  // say so, or the output looks finished.
  // Only this turn's calls count: one an earlier run never finished (cut off by Stop) doesn't hide it.
  const turnStart = items.findLastIndex((i) => i.type === "user");
  const toolPending = items.some((i, n) => n > turnStart && i.type === "tool" && i.ok === null);
  const working = running && !streaming && !toolPending;
  // The prompt whose run is going on now: its timer ticks.
  const current = items[turnStart];
  const currentPrompt = running && current?.type === "user" && current.endedAt === undefined ? turnStart : -1;

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when content grows or the panel resizes
  useEffect(() => pin(), [itemCount, rawCount, streamingLength, raw, full, fullScreen]);

  const showEarlier = (hidden: number, step: number, more: (step: number) => void) =>
    hidden > 0 && (
      <button
        type="button"
        onClick={() => {
          release();
          more(step);
        }}
        className="mb-1 cursor-pointer self-start text-[11px] text-muted-foreground underline-offset-2 hover:text-ink hover:underline"
      >
        Show {Math.min(hidden, step)} earlier of {hidden}
      </button>
    );

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        fullScreen ? "fixed inset-0 z-50 bg-paper p-3 lg:px-6 lg:py-4" : "h-full",
      )}
      role={fullScreen ? "dialog" : undefined}
      aria-modal={fullScreen ? true : undefined}
      aria-label={fullScreen ? "Output, full screen" : undefined}
    >
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 pb-2.5">
        {!raw && (
          <label
            className="flex cursor-pointer items-center gap-2 text-xs whitespace-nowrap text-muted-foreground select-none"
            title="Show every command and tool output in full, instead of one line each"
          >
            Full view
            <Switch checked={full} onCheckedChange={setFull} />
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-2 text-xs whitespace-nowrap text-muted-foreground select-none">
          Raw output
          <Switch checked={raw} onCheckedChange={setRaw} />
        </label>
        <Button
          size="sm"
          variant="ghost"
          className="-my-1 -mr-1.5 whitespace-nowrap text-muted-foreground"
          onClick={() => setFullScreen((on) => !on)}
          title={fullScreen ? "Back to the pane (Esc)" : "Show the output full screen"}
          aria-pressed={fullScreen}
        >
          {fullScreen ? <Minimize2Icon /> : <Maximize2Icon />}
          {fullScreen ? "Exit full screen" : "Full screen"}
        </Button>
      </div>
      <div
        ref={scrollRef}
        className="scroll-quiet min-h-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface"
      >
        {closed ? (
          <p className="p-4 text-[13px] text-muted-foreground">
            This task is no longer available: its repository was hidden in Settings → Security.
          </p>
        ) : raw && rawLines.length === 0 ? (
          <p className="p-4 text-[13px] text-muted-foreground">No raw output kept for this task.</p>
        ) : !raw && items.length === 0 && !streaming && !working ? (
          <p className="p-4 text-[13px] text-muted-foreground">{emptyText}</p>
        ) : raw ? (
          <pre className="flex min-h-full flex-col bg-paper-2 px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-ink-2">
            {showEarlier(hiddenRaw, RAW_WINDOW * 2, (step) => setRawLimit((n) => n + step))}
            {shownRaw.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the line's sequence number, kept through the cap
              <RawRow key={rawStart + hiddenRaw + i} line={r} />
            ))}
          </pre>
        ) : (
          <div className={cn("flex flex-col gap-2 px-4 py-3.5", !full && "max-w-3xl 2xl:max-w-5xl 3xl:mx-auto 3xl:w-full", !full && fullScreen && "mx-auto w-full")}>
            {showEarlier(hiddenItems, ITEM_WINDOW * 2, (step) => setItemLimit((n) => n + step))}
            {shownItems.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: append-only
              <div key={hiddenItems + i} className="offscreen-skip">
                <LiveRow item={item} labels={labels} full={full} running={running} ticking={hiddenItems + i === currentPrompt} />
              </div>
            ))}
            {streaming && (
              <div>
                <StreamingMarkdown text={streaming} />
                <span className="mt-1 inline-block h-3.5 w-0.75 animate-pulse rounded-full bg-signal align-middle motion-reduce:animate-none" />
              </div>
            )}
            {working && (
              <WorkingRow
                reason={workingReason(items, { background, compacting, turnEnded })}
                since={current?.type === "user" ? current.at : undefined}
                lastOutputAt={lastOutputAt}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The reply being generated, split into blocks at blank lines (outside code fences). Finished blocks
 * are memoized, so each token re-parses only the last block, not the whole message so far.
 */
function StreamingMarkdown({ text }: { text: string }) {
  const blocks: string[] = [];
  let start = 0;
  let fenced = false;
  let lineStart = 0;
  while (lineStart <= text.length) {
    const end = text.indexOf("\n", lineStart);
    const lineEnd = end === -1 ? text.length : end;
    const line = text.slice(lineStart, lineEnd);
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && line.trim() === "" && lineStart > start) {
      blocks.push(text.slice(start, lineStart));
      start = lineEnd + 1;
    }
    if (end === -1) break;
    lineStart = end + 1;
  }
  if (start < text.length) blocks.push(text.slice(start));
  return (
    <div className="flex flex-col gap-1.5">
      {blocks.map((block, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: append-only
        <Markdown key={i}>{block}</Markdown>
      ))}
    </div>
  );
}

// Raw lines are appended, never changed: each row renders once instead of on every flush (up to
// 1000 rows, ten times a second while a task runs).
const RawRow = memo(function RawRow({ line }: { line: LiveState["raw"][number] }) {
  return (
    <div className={cn("offscreen-skip", line.src === "stderr" && "text-danger-ink")}>
      <Linkified text={line.line} />
    </div>
  );
});

// Items never change once added (a finished tool call is replaced by a new object), so a row
// re-renders only when its own item does, and old messages aren't re-parsed on every token.
const LiveRow = memo(function LiveRow({
  item,
  labels,
  full,
  running,
  ticking,
}: {
  item: LiveItem;
  labels: UserLabels;
  full: boolean;
  running: boolean;
  /** This is the prompt the task is running now: its timer counts up. */
  ticking: boolean;
}) {
  switch (item.type) {
    case "user":
      return (
        <div className="my-1.5 ml-auto flex w-fit max-w-[85%] min-w-0 flex-col gap-1.5 rounded-lg border border-rule-strong bg-paper-3 px-3 py-2">
          <div className="flex items-center justify-between gap-4">
            <span className="label-mono text-[10px] text-muted-foreground">{item.reply ? labels.reply : labels.first}</span>
            <PromptTimer at={item.at} endedAt={item.endedAt} ticking={ticking} />
          </div>
          <Markdown>{item.text}</Markdown>
          {(item.prompts.length > 0 || item.attachments.length > 0 || (item.skills?.length ?? 0) > 0) && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <SkillMark skills={item.skills} />
              {item.prompts.length > 0 && (
                <span className="flex min-w-0 items-center gap-1" title="Prompts sent with it">
                  <LibraryBigIcon className="size-3 shrink-0" />
                  <span className={full ? "break-words" : "truncate"}>{item.prompts.join(", ")}</span>
                </span>
              )}
              {item.attachments.length > 0 && (
                <span className="flex min-w-0 items-center gap-1" title="Attached files">
                  <PaperclipIcon className="size-3 shrink-0" />
                  <span className={full ? "break-all" : "truncate"}>{item.attachments.map((a) => a.name).join(", ")}</span>
                </span>
              )}
            </div>
          )}
          <AttachmentList files={item.attachments.filter((a) => PREVIEWABLE_IMAGE_TYPES.includes(a.mime))} />
        </div>
      );
    case "message":
      return <Markdown className="py-0.5">{item.text}</Markdown>;
    case "tool":
      return <ToolRow item={item} full={full} running={running} />;
    case "file-edit":
      return (
        <div className="flex items-start gap-2 px-2.5 font-mono text-[11px] break-all text-signal-ink">
          <FilePenIcon className="mt-0.5 size-3 shrink-0" />
          {item.path}
        </div>
      );
    case "warning":
      return (
        <div className="flex items-start gap-2 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs leading-snug text-warning-ink">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-warning-ink" />
          {item.text}
        </div>
      );
    case "init":
      return (
        <div className="flex items-center gap-2 px-2.5 font-mono text-[11px] text-muted-foreground">
          <CpuIcon className="size-3" />
          {item.model} · {item.permissionMode}
        </div>
      );
  }
});

/**
 * The current time, moving once a second while `on` and the window is the active one (a background
 * window doesn't re-render for a clock nobody sees; it catches up when it's looked at again).
 */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => {
      if (isWindowActive()) setNow(Date.now());
    }, 1000);
    const unsubscribe = onWindowActive((active) => {
      if (active) setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [on]);
  return now;
}

/** How long a prompt's run took, or has been going (counting up while it runs). */
function PromptTimer({ at, endedAt, ticking }: { at?: number; endedAt?: number; ticking: boolean }) {
  const live = ticking && at !== undefined && endedAt === undefined;
  const now = useNow(live);
  if (at === undefined || (!live && endedAt === undefined)) return null;
  const seconds = ((endedAt ?? now) - at) / 1000;
  return (
    <span
      className={cn("flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums", live ? "text-signal-ink" : "text-muted-foreground")}
      title={live ? "Running for" : "This prompt's run took"}
    >
      <ClockIcon className="size-3" />
      {formatDuration(seconds)}
    </span>
  );
}

/** The CLI wrote nothing for this long: said so, in the warning colour, so a stuck run is noticed. */
const QUIET_MS = 2 * 60 * 1000;

/**
 * Shown under the output while the task runs and nothing is streaming or pending: what it's doing
 * (`workingReason`), how long the prompt has run, and when the CLI last wrote anything.
 */
function WorkingRow({ reason, since, lastOutputAt }: { reason: string; since?: number; lastOutputAt: number | null }) {
  const now = useNow(true);
  const quiet = lastOutputAt === null ? null : Math.max(0, now - lastOutputAt);
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5 text-[12px] text-muted-foreground">
      <LoaderIcon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
      <span className="min-w-0 break-words">{reason}…</span>
      {since !== undefined && <span className="font-mono text-[11px] tabular-nums">{formatDuration((now - since) / 1000)}</span>}
      {quiet !== null && (
        <span
          className={cn("text-[11px] whitespace-nowrap", quiet >= QUIET_MS && "text-warning-ink")}
          title="The last time the CLI wrote anything (output, thinking or a tool call)"
        >
          · {quiet < 5000 ? "the CLI is writing" : quiet >= QUIET_MS ? `no output from the CLI for ${formatDuration(quiet / 1000)}` : `last output ${formatDuration(quiet / 1000)} ago`}
        </span>
      )}
    </div>
  );
}

/**
 * One tool call. Compact: a line each (command and error cut to fit); a click opens that one call.
 * Full view (or opened): the whole input, wrapped, and the tool's output below it.
 */
function ToolRow({ item, full, running }: { item: Extract<LiveItem, { type: "tool" }>; full: boolean; running: boolean }) {
  const [opened, setOpened] = useState(false);
  const input = item.detail ?? item.summary;
  const output = item.output ?? item.result;
  // Worth opening only when there's more than the one line already shows.
  const more = Boolean(item.detail || item.output || (item.result && item.ok !== false));
  const open = full || opened;
  const skill = item.tool === "Skill";
  const head = (
    <>
      {item.ok === null ? (
        // Unfinished on a task that isn't running (cut off): a still icon, never a spinner.
        <LoaderIcon className={cn("mt-0.5 size-3 shrink-0 text-muted-foreground", running && "animate-spin")} />
      ) : item.ok ? (
        <CheckIcon className="mt-0.5 size-3 shrink-0 text-success-ink" />
      ) : (
        <XIcon className="mt-0.5 size-3 shrink-0 text-danger-ink" />
      )}
      {skill ? (
        <SparklesIcon className="mt-0.5 size-3 shrink-0 text-signal-ink" />
      ) : (
        <WrenchIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
      )}
      <span className="shrink-0 font-medium text-ink">{item.tool}</span>
      {open ? (
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-muted-foreground [overflow-wrap:anywhere]">
          {/* Links can't sit inside the row's toggle button: shown plain there. */}
          {!full && more ? input : <Linkified text={input} />}
        </span>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-muted-foreground" title={item.summary}>
            {item.summary}
          </span>
          {item.result && item.ok === false && (
            <span className="max-w-[40%] truncate text-danger-ink" title={item.result}>
              {item.result}
            </span>
          )}
        </>
      )}
      {!full && more && (
        <ChevronRightIcon
          className={cn("mt-0.5 size-3 shrink-0 text-muted-foreground transition-transform", opened && "rotate-90")}
        />
      )}
    </>
  );
  const rowClass = cn(
    "flex w-full items-start gap-2 px-2.5 py-1.5 text-left font-mono text-[11px] text-ink-2",
    !full && more && "cursor-pointer hover:bg-paper-3",
  );
  return (
    <div className={cn("overflow-hidden rounded-md", skill ? "bg-signal-soft" : "bg-paper-2")}>
      {!full && more ? (
        <button type="button" className={rowClass} aria-expanded={opened} onClick={() => setOpened((o) => !o)}>
          {head}
        </button>
      ) : (
        <div className={rowClass}>{head}</div>
      )}
      {open && output && (
        <pre
          className={cn(
            "scroll-quiet max-h-80 overflow-auto border-t border-rule px-2.5 py-1.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]",
            item.ok === false ? "text-danger-ink" : "text-muted-foreground",
          )}
        >
          <Linkified text={output} />
        </pre>
      )}
    </div>
  );
}
