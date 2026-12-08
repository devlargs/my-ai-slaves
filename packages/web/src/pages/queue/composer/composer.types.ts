import type { TaskEffort } from "@my-ai-slaves/shared";

export const EFFORT_LABELS: Record<TaskEffort, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };

/** A Select option. */
export interface PickOption {
  value: string;
  label: string;
}

/** What a task (or its preview) is sent with besides the message. */
export interface PreviewRequest {
  repo: string;
  message: string;
  attachmentIds: string[];
  promptIds: string[];
  repoPromptIds: string[] | undefined;
  extraRepos: string[];
  extraRepoPromptIds: Record<string, string[]>;
}
