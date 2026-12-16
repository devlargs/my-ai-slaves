import type { ComposeStatus, WorkingChanges } from "@my-ai-slaves/shared";

/** What the graph's overlay says while the AI composes commits in the background. */
export const COMPOSING_LABEL = "Composing commits with AI…";

/** How often the graph asks how composing is going (only while it composes). */
export const COMPOSE_POLL_MS = 1500;

/** "Compose commits with AI" needs something staged, no merge or conflicts, and no graph action running. */
export function canComposeCommits(changes: WorkingChanges | null, busy: boolean): boolean {
  return !!changes && !busy && !changes.merge && changes.conflicted.length === 0 && changes.staged.length > 0;
}

export type ComposeStep = { kind: "wait" } | { kind: "done"; error: string | null };

/** What a status read means while composing: keep waiting (still composing, or the read failed), or it's over. */
export function composeStep(status: ComposeStatus | null): ComposeStep {
  if (!status || status.composing) return { kind: "wait" };
  return { kind: "done", error: status.error };
}
