import type { CreateTaskRequest, WorkingChanges } from "@my-ai-slaves/shared";

/** The task's whole message (its first line is the title): nothing else is added to what the CLI gets. */
export const COMPOSE_COMMITS_MESSAGE = [
  "Compose the staged changes into commits",
  "",
  "Split what is staged (`git diff --cached`) into small, logical commits, in a sensible order, each with a clear " +
    "message that follows this repo's commit conventions (a one-line summary, and a body when it helps).",
  "Commit only the staged changes: keep the unstaged and untracked changes uncommitted, as they are.",
  "Don't push, switch branches, or amend or rewrite existing commits.",
].join("\n");

/** "Compose commits with AI" needs something staged, no merge or conflicts, and no graph action running. */
export function canComposeCommits(changes: WorkingChanges | null, busy: boolean): boolean {
  return !!changes && !busy && !changes.merge && changes.conflicted.length === 0 && changes.staged.length > 0;
}

/** The task it queues: the repo's account chain, Auto mode, and none of the repo's prompts (the message says it all). */
export function composeCommitsTask(repoId: string): CreateTaskRequest {
  return { repo: repoId, message: COMPOSE_COMMITS_MESSAGE, accountOverride: null, mode: "auto", repoPromptIds: [], extraRepos: [] };
}
