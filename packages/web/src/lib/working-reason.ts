import type { LiveItem, LiveState } from "./store";

/**
 * What a running task is doing while nothing streams and no tool call is open: the line the live
 * output shows instead of a bare "Working…". Read from this prompt's output so far and what the CLI
 * said it runs in the background.
 */
export function workingReason(
  items: LiveItem[],
  live: Pick<LiveState, "background" | "compacting" | "turnEnded">,
): string {
  if (live.compacting) return "Compacting the conversation (it got too long for the model)";
  const running = live.background.filter((b) => b.status === "running");
  if (running.length > 0) {
    const names = running.map((b) => b.description).filter(Boolean);
    const what = running.length === 1 ? "1 background task" : `${running.length} background tasks`;
    return `Waiting on ${what}${names.length > 0 ? `: ${names.join(", ")}` : ""}`;
  }
  if (live.turnEnded) return "The agent is done; waiting for the CLI to exit";
  const turnStart = items.findLastIndex((i) => i.type === "user");
  const turn = items.slice(turnStart + 1);
  // Nothing from the CLI yet: it's still starting (its settings, plugins, the session it resumes).
  if (!turn.some((i) => i.type !== "warning")) return "Starting the CLI";
  const last = turn.findLast((i) => i.type !== "file-edit");
  if (last?.type === "warning" && last.text.startsWith("API retry")) return "Retrying the model's API";
  if (last?.type === "init") return "Waiting for the model's first reply";
  if (last?.type === "tool") return `Thinking about what ${last.tool} returned`;
  return "Thinking";
}
