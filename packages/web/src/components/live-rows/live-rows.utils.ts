import type { ToolItem, UserItem } from "./live-rows.types";

/** Whether a message shows the line of prompts, files and skills sent with it. */
export const hasExtras = (item: UserItem): boolean =>
  item.prompts.length > 0 || item.attachments.length > 0 || (item.skills?.length ?? 0) > 0;

/** A prompt's timer: null when there's nothing to show, else whether it counts up (`live`). */
export function promptTimerState(
  at: number | undefined,
  endedAt: number | undefined,
  ticking: boolean,
): { live: boolean } | null {
  const live = ticking && at !== undefined && endedAt === undefined;
  if (at === undefined || (!live && endedAt === undefined)) return null;
  return { live };
}

/** What a tool row shows: its input, its output, and whether opening it shows more than its one line. */
export function toolRowParts(item: ToolItem): { input: string; output: string | null; more: boolean; skill: boolean } {
  return {
    input: item.detail ?? item.summary,
    output: item.output ?? item.result,
    // Worth opening only when there's more than the one line already shows.
    more: Boolean(item.detail || item.output || (item.result && item.ok !== false)),
    skill: item.tool === "Skill",
  };
}
