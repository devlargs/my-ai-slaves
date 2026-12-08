import type { LiveItem } from "@/lib/store";
import { formatDuration } from "@/lib/utils";
import { QUIET_MS } from "./live-output.types";

/** The last `limit` entries of a list, and how many earlier ones are hidden. */
export function lastWindow<T>(list: T[], limit: number): { hidden: number; shown: T[] } {
  const hidden = Math.max(0, list.length - limit);
  return { hidden, shown: hidden > 0 ? list.slice(hidden) : list };
}

/**
 * Where the current turn stands: whether the agent is still working with nothing else to show, and
 * which row is the prompt whose run is going on now (-1 for none).
 */
export function turnState(
  items: LiveItem[],
  running: boolean,
  streaming: string,
): { working: boolean; current: LiveItem | undefined; currentPrompt: number } {
  // Between tool calls (every one ticked) and before the reply streams, the agent is still thinking:
  // say so, or the output looks finished.
  // Only this turn's calls count: one an earlier run never finished (cut off by Stop) doesn't hide it.
  const turnStart = items.findLastIndex((i) => i.type === "user");
  const toolPending = items.some((i, n) => n > turnStart && i.type === "tool" && i.ok === null);
  const working = running && !streaming && !toolPending;
  // The prompt whose run is going on now: its timer ticks.
  const current = items[turnStart];
  const currentPrompt = running && current?.type === "user" && current.endedAt === undefined ? turnStart : -1;
  return { working, current, currentPrompt };
}

/**
 * The reply being generated, split into blocks at blank lines (outside code fences), so finished
 * blocks can be memoized and each token re-parses only the last block.
 */
export function streamingBlocks(text: string): string[] {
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
  return blocks;
}

/** When the CLI last wrote anything, `quiet` ms ago. */
export function quietText(quiet: number): string {
  return quiet < 5000
    ? "the CLI is writing"
    : quiet >= QUIET_MS
      ? `no output from the CLI for ${formatDuration(quiet / 1000)}`
      : `last output ${formatDuration(quiet / 1000)} ago`;
}
