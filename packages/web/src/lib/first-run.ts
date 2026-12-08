import type { ActivityEntry } from "@my-ai-slaves/shared";

/**
 * The start of the task's latest first run (not a reply): the run that carried the base prompts and the
 * task message. Undefined while the task hasn't run, so the task view still shows the message on its own.
 */
export function latestFirstRunStart(entries: readonly ActivityEntry[]): ActivityEntry | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e?.event === "started" && e.data?.kind !== "reply") return e;
  }
  return undefined;
}
