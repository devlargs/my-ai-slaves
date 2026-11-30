import type { TaskMode } from "@my-ai-slaves/shared";

/** The Mode picker's choices (composer and reply box). */
export const MODE_OPTIONS: { value: TaskMode; label: string }[] = [
  { value: "ask", label: "Ask" },
  { value: "plan", label: "Plan" },
  { value: "auto", label: "Auto" },
];

export const MODE_TITLE =
  "Ask: answers without changing anything. Plan: researches and proposes a plan, no edits. Auto: works with the permission mode from Settings.";

export const NO_REPO_MODE_TITLE = "No repository: Ask only. It answers without changing anything.";

/**
 * The reply box's starting mode: a planned task's next reply usually approves the plan, so it starts on
 * Auto (the run can then edit); Ask and Auto tasks keep their mode.
 */
export function replyModeDefault(taskMode: TaskMode): TaskMode {
  return taskMode === "plan" ? "auto" : taskMode;
}
