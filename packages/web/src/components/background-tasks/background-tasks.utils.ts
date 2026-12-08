import { type BackgroundTask, backgroundElapsed } from "@/lib/store";
import { formatDuration } from "@/lib/utils";

const tokenFormat = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

/** "12.4K tokens". */
export function tokensText(tokens: number): string {
  return `${tokenFormat.format(tokens)} tokens`;
}

/** "1 tool call", "7 tool calls". */
export function toolCallsText(toolUses: number): string {
  return toolUses === 1 ? "1 tool call" : `${toolUses} tool calls`;
}

/** A summary on one line: markdown marks and line breaks dropped (the task's view shows it rendered). */
export function oneLine(text: string): string {
  return text
    .replace(/[*_`]+/g, "")
    .replace(/^\s*(#+|[-*+>]|\d+\.)\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Grep · 12.4K tokens · 7 tool calls": how far a subagent got, from the CLI's latest report. */
export function progressText(task: BackgroundTask): string {
  const p = task.progress;
  if (!p) return "";
  const parts: string[] = [];
  if (p.lastTool) parts.push(p.lastTool);
  if (p.tokens > 0) parts.push(tokensText(p.tokens));
  if (p.toolUses > 0) parts.push(toolCallsText(p.toolUses));
  return parts.join(" · ");
}

/** The line under a task's row: its progress while it runs, then its summary (or its last progress). */
export function rowStep(task: BackgroundTask): string {
  return task.status === "running" ? progressText(task) : task.summary ? oneLine(task.summary) : progressText(task);
}

/** The task view's facts line: how long it ran, its tokens and tool calls, and its last tool while it runs. */
export function taskFacts(task: BackgroundTask, now: number): string {
  const p = task.progress;
  return [
    formatDuration(backgroundElapsed(task, now) / 1000),
    p && p.tokens > 0 ? tokensText(p.tokens) : null,
    p && p.toolUses > 0 ? toolCallsText(p.toolUses) : null,
    p?.lastTool && task.status === "running" ? `last used ${p.lastTool}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "1 earlier step dropped", "3 earlier steps dropped". */
export function droppedText(dropped: number): string {
  return dropped === 1 ? "1 earlier step dropped" : `${dropped} earlier steps dropped`;
}
