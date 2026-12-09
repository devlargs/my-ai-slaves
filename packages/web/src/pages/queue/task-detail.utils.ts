import type { ActivityEntry, TaskView } from "@my-ai-slaves/shared";
import { latestFirstRunStart } from "@/lib/first-run";

export interface TaskFlags {
  /** Waiting for you: needs review, or stopped part-way. */
  awaitingReview: boolean;
  /** Ask and Plan runs are read-only: whatever changed in the checkout meanwhile isn't theirs, so no Diff tab. */
  readOnly: boolean;
  /** Its changes can be reviewed in the Diff tab. */
  reviewable: boolean;
  /** The reply box shows: a session to continue, a review to answer, or a run to follow up (one reply at a time). */
  replyable: boolean;
  /** A reply sent now waits for the current (or next) run to end. */
  replyWaits: boolean;
}

export function taskFlags(task: TaskView): TaskFlags {
  const awaitingReview = task.status === "needs-review" || task.status === "interrupted";
  const readOnly = task.mode === "ask" || task.mode === "plan";
  return {
    awaitingReview,
    readOnly,
    reviewable: Boolean(task.checkout || task.branch) && awaitingReview && !readOnly,
    replyable:
      !task.waitingReply &&
      (task.status === "needs-review" ||
        task.status === "running" ||
        (task.status === "pending" && task.pendingReply === null) ||
        (task.status === "interrupted" && Boolean(task.session))),
    replyWaits: task.status === "pending" || task.status === "running",
  };
}

/** What the CLI received on the session's first run, read from that run's "started" activity entry. */
export interface FirstRunSummary {
  account: string | null;
  /** The names of the prompt layers that had something in them. */
  included: string[];
  /** The repo prompts sent ("repo: name" for another repo's), or null for an older entry that doesn't list them. */
  repoPrompts: string | null;
  /** The saved prompts sent, by name. */
  boundPrompts: string;
  skills: string[];
  /** The exact text piped to the CLI. */
  prompt: string;
  /** How many replies continued the same session since. */
  replies: number;
}

/** The session's first run as the task view shows it, or null while the task hasn't run. */
export function firstRunSummary(entries: ActivityEntry[]): FirstRunSummary | null {
  const fresh = latestFirstRunStart(entries);
  if (!fresh) return null;
  const data = fresh.data ?? {};
  const layers = (data.layers as { name: string; included: boolean }[] | undefined) ?? [];
  const repoPrompts = data.repoPrompts as { repo?: string; name: string }[] | undefined;
  return {
    account: fresh.account,
    included: layers.filter((l) => l.included).map((l) => l.name),
    repoPrompts:
      repoPrompts === undefined
        ? null
        : (Array.isArray(repoPrompts) ? repoPrompts : [])
            .map((p) => (p.repo && p.repo !== fresh.repo ? `${p.repo}: ${p.name}` : p.name))
            .join(", "),
    boundPrompts: ((data.boundPrompts as { name: string }[] | undefined) ?? []).map((p) => p.name).join(", "),
    skills: Array.isArray(data.skills) ? (data.skills as unknown[]).map(String) : [],
    prompt: String(data.prompt ?? ""),
    replies: entries.filter((e) => e.event === "started" && e.data?.kind === "reply").length,
  };
}
