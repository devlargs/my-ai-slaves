import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CopyIcon,
  CpuIcon,
  FilePenIcon,
  LibraryBigIcon,
  LoaderIcon,
  PaperclipIcon,
  SparklesIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import { PREVIEWABLE_IMAGE_TYPES } from "@my-ai-slaves/shared";
import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AttachmentList } from "@/components/attachments";
import { Linkified } from "@/components/linkified";
import { Markdown } from "@/components/markdown";
import { SkillMark } from "@/components/skill-picker";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { replyCopyText, selectionInside } from "@/lib/reply-copy";
import type { LiveItem } from "@/lib/store";
import { cn, formatDuration } from "@/lib/utils";
import { isWindowActive, onWindowActive } from "@/lib/window-active";

// The rows of a task's live output (and of a background task's view).

/** What your messages are labelled in the output (a task's first message and replies). */
export interface UserLabels {
  first: string;
  reply: string;
}

// Items never change once added (a finished tool call is replaced by a new object), so a row
// re-renders only when its own item does, and old messages aren't re-parsed on every token.
export const LiveRow = memo(function LiveRow({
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
      return <ReplyRow text={item.text} />;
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

/** An agent reply. Right-click: a menu with Copy (the selection inside it, else the whole reply). */
function ReplyRow({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; copy: string } | null>(null);
  return (
    <div
      ref={ref}
      onContextMenu={(e) => {
        e.preventDefault();
        const selected = ref.current ? selectionInside(ref.current, window.getSelection()) : null;
        setMenu({ x: e.clientX, y: e.clientY, copy: replyCopyText(text, selected) });
      }}
    >
      <Markdown className="py-0.5">{text}</Markdown>
      {menu && (
        <DropdownMenu key={`${menu.x},${menu.y}`} open modal={false} onOpenChange={(o) => !o && setMenu(null)}>
          {/* In the body: the output rows are contained (`offscreen-skip`), which would pin a fixed anchor to the row. */}
          {createPortal(
            <DropdownMenuTrigger asChild>
              <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu.x, top: menu.y }} />
            </DropdownMenuTrigger>,
            document.body,
          )}
          <DropdownMenuContent align="start" side="bottom" className="min-w-36">
            <DropdownMenuItem onSelect={() => void navigator.clipboard?.writeText(menu.copy)}>
              <CopyIcon />
              Copy
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/**
 * The current time, moving once a second while `on` and the window is the active one (a background
 * window doesn't re-render for a clock nobody sees; it catches up when it's looked at again).
 */
export function useNow(on: boolean): number {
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

/**
 * One tool call. Compact: a line each (command and error cut to fit); a click opens that one call.
 * Full view (or opened): the whole input, wrapped, and the tool's output below it.
 */
export function ToolRow({ item, full, running }: { item: Extract<LiveItem, { type: "tool" }>; full: boolean; running: boolean }) {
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
