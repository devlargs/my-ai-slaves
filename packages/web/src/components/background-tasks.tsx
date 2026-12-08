import { BotIcon, CheckIcon, ChevronRightIcon, LoaderIcon, SquareIcon, TerminalIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { LiveRow, type UserLabels, useNow } from "@/components/live-rows";
import { Markdown } from "@/components/markdown";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useStickToBottom } from "@/lib/stick-to-bottom";
import { type BackgroundTask, backgroundElapsed } from "@/lib/store";
import { cn, formatDuration } from "@/lib/utils";

/** Steps rendered at first in a background task's view; earlier ones load on demand. */
const STEP_WINDOW = 150;

const KIND_LABEL: Record<BackgroundTask["kind"], string> = { agent: "Agent", command: "Command", other: "Task" };
const STATUS_LABEL: Record<BackgroundTask["status"], string> = {
  running: "Running",
  completed: "Done",
  failed: "Failed",
  stopped: "Stopped",
};
const STATUS_BADGE: Record<BackgroundTask["status"], BadgeVariant> = {
  running: "signal",
  completed: "success",
  failed: "destructive",
  stopped: "secondary",
};

const tokenFormat = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

/** A summary on one line: markdown marks and line breaks dropped (the task's view shows it rendered). */
function oneLine(text: string): string {
  return text
    .replace(/[*_`]+/g, "")
    .replace(/^\s*(#+|[-*+>]|\d+\.)\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Grep · 12.4K tokens · 7 tool calls": how far a subagent got, from the CLI's latest report. */
function progressText(task: BackgroundTask): string {
  const p = task.progress;
  if (!p) return "";
  const parts: string[] = [];
  if (p.lastTool) parts.push(p.lastTool);
  if (p.tokens > 0) parts.push(`${tokenFormat.format(p.tokens)} tokens`);
  if (p.toolUses > 0) parts.push(p.toolUses === 1 ? "1 tool call" : `${p.toolUses} tool calls`);
  return parts.join(" · ");
}

function StatusIcon({ status, className }: { status: BackgroundTask["status"]; className?: string }) {
  switch (status) {
    case "running":
      return <LoaderIcon className={cn("size-3.5 shrink-0 animate-spin text-signal-ink motion-reduce:animate-none", className)} />;
    case "completed":
      return <CheckIcon className={cn("size-3.5 shrink-0 text-success-ink", className)} />;
    case "failed":
      return <XIcon className={cn("size-3.5 shrink-0 text-danger-ink", className)} />;
    case "stopped":
      return <SquareIcon className={cn("size-3 shrink-0 text-muted-foreground", className)} />;
  }
}

function KindIcon({ kind }: { kind: BackgroundTask["kind"] }) {
  return kind === "command" ? (
    <TerminalIcon className="size-3 shrink-0 text-muted-foreground" />
  ) : (
    <BotIcon className="size-3 shrink-0 text-muted-foreground" />
  );
}

/**
 * What the CLI runs (or ran, this prompt) in the background: a row each, with its state, how long it
 * has run and its latest step. A click opens it.
 */
export function BackgroundTasks({
  tasks,
  running,
  full,
  labels,
}: {
  tasks: BackgroundTask[];
  running: boolean;
  full: boolean;
  labels: UserLabels;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const ticking = running && tasks.some((t) => t.status === "running");
  const now = useNow(ticking);
  const opened = tasks.find((t) => t.id === openId) ?? null;
  // The list was cleared (the next prompt started): nothing left to show.
  useEffect(() => {
    if (openId !== null && !opened) setOpenId(null);
  }, [openId, opened]);
  const runningCount = tasks.filter((t) => t.status === "running").length;

  return (
    <section aria-label="Background tasks" className="mt-1 flex flex-col overflow-hidden rounded-md border border-rule">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-rule bg-paper-2 px-2.5 py-1.5">
        <span className="label-mono text-[10px] whitespace-nowrap text-muted-foreground">Background tasks</span>
        <span className="font-mono text-[10px] whitespace-nowrap text-muted-foreground tabular-nums">
          {runningCount > 0 ? `${runningCount} running of ${tasks.length}` : tasks.length}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-rule">
        {tasks.map((task) => {
          const step = task.status === "running" ? progressText(task) : (task.summary ? oneLine(task.summary) : progressText(task));
          return (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => setOpenId(task.id)}
                className="flex w-full cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-left text-[12px] hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
                title={`Open ${task.description || "this background task"}`}
              >
                <span className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                  <StatusIcon status={task.status} />
                  <KindIcon kind={task.kind} />
                  <span className={cn("min-w-0 truncate text-ink", task.kind === "command" && "font-mono text-[11px]")}>
                    {task.description || KIND_LABEL[task.kind]}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline">{KIND_LABEL[task.kind]}</Badge>
                  {task.status !== "running" && <Badge variant={STATUS_BADGE[task.status]}>{STATUS_LABEL[task.status]}</Badge>}
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {formatDuration(backgroundElapsed(task, now) / 1000)}
                  </span>
                  <ChevronRightIcon className="size-3 text-muted-foreground" />
                </span>
                {step && (
                  <span className="w-full truncate pl-5.5 font-mono text-[11px] text-muted-foreground" title={step}>
                    {step}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog open={opened !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        {opened && <BackgroundTaskView task={opened} now={now} running={running} full={full} labels={labels} />}
      </Dialog>
    </section>
  );
}

/** One background task: what it is, how far it got, its own messages and tool calls (live), how it ended. */
function BackgroundTaskView({
  task,
  now,
  running,
  full,
  labels,
}: {
  task: BackgroundTask;
  now: number;
  running: boolean;
  full: boolean;
  labels: UserLabels;
}) {
  const [limit, setLimit] = useState(STEP_WINDOW);
  const { ref, pin, release } = useStickToBottom<HTMLDivElement>(task.id);
  const itemCount = task.items.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow new steps as they come
  useEffect(() => pin(), [itemCount, task.summary]);
  const hidden = Math.max(0, task.items.length - limit);
  const shown = hidden > 0 ? task.items.slice(hidden) : task.items;
  const p = task.progress;
  const facts = [
    formatDuration(backgroundElapsed(task, now) / 1000),
    p && p.tokens > 0 ? `${tokenFormat.format(p.tokens)} tokens` : null,
    p && p.toolUses > 0 ? (p.toolUses === 1 ? "1 tool call" : `${p.toolUses} tool calls`) : null,
    p?.lastTool && task.status === "running" ? `last used ${p.lastTool}` : null,
  ].filter(Boolean);
  const isRunning = task.status === "running";

  return (
    <DialogContent className="h-[min(85vh,52rem)] max-w-3xl gap-3 p-4 lg:p-5">
      <div className="flex flex-col gap-1.5 pr-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            <KindIcon kind={task.kind} />
            {KIND_LABEL[task.kind]}
          </Badge>
          <Badge variant={STATUS_BADGE[task.status]}>
            <StatusIcon status={task.status} className="size-3" />
            {STATUS_LABEL[task.status]}
          </Badge>
        </div>
        <DialogTitle className={cn("break-words", task.kind === "command" && "font-mono text-sm")}>
          {task.description || KIND_LABEL[task.kind]}
        </DialogTitle>
        <DialogDescription className="font-mono text-[11px] tabular-nums">{facts.join(" · ")}</DialogDescription>
      </div>
      <div ref={ref} className="scroll-quiet min-h-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface">
        <div className="flex flex-col gap-2 px-3.5 py-3">
          {task.dropped > 0 && (
            <p className="text-[11px] text-muted-foreground">
              {task.dropped === 1 ? "1 earlier step dropped" : `${task.dropped} earlier steps dropped`} (only the newest are kept).
            </p>
          )}
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => {
                release();
                setLimit((n) => n + STEP_WINDOW * 2);
              }}
              className="cursor-pointer self-start text-[11px] text-muted-foreground underline-offset-2 hover:text-ink hover:underline"
            >
              Show {Math.min(hidden, STEP_WINDOW * 2)} earlier of {hidden}
            </button>
          )}
          {shown.map((item, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: append-only (the cap drops from the front, counted in `dropped`)
            <div key={task.dropped + hidden + i} className="offscreen-skip">
              <LiveRow item={item} labels={labels} full={full} running={running && isRunning} ticking={false} />
            </div>
          ))}
          {task.items.length === 0 && (
            <p className="text-[13px] text-muted-foreground">
              {task.kind === "command"
                ? "A background command: the CLI reports what it runs and how it ended, not its output."
                : "No activity reported by the CLI yet."}
            </p>
          )}
          {isRunning && running && (
            <div className="flex items-center gap-2 px-2.5 py-1 text-[12px] text-muted-foreground">
              <LoaderIcon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
              Still running…
            </div>
          )}
          {task.summary && (
            <div className="mt-1 flex flex-col gap-1 rounded-md border border-rule bg-paper-2 px-3 py-2">
              <span className="label-mono text-[10px] text-muted-foreground">
                {task.status === "failed" ? "How it failed" : "Its summary"}
              </span>
              <Markdown>{task.summary}</Markdown>
            </div>
          )}
        </div>
      </div>
    </DialogContent>
  );
}
