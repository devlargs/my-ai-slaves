import type { PullMode } from "@my-ai-slaves/shared";

export type GitAction = "undo" | "redo" | "pull" | "push" | "branch" | "stash" | "pop" | "ref";

export const PULL_KEY = "git-graph.pull-mode";

export const PULL_LABELS: Record<PullMode, string> = {
  fetch: "Fetch All",
  "pull-ff": "Pull (fast-forward if possible)",
  "pull-ff-only": "Pull (fast-forward only)",
  "pull-rebase": "Pull (rebase)",
};

export const PULL_MODES = Object.keys(PULL_LABELS) as PullMode[];
