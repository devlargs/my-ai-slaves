import type { TaskView } from "@my-ai-slaves/shared";
import type { LiveItem } from "@/lib/store/live-state.types";

/** The task fields the facts table reads. */
export type TaskFactsSource = Pick<
  TaskView,
  "id" | "repo" | "extraRepos" | "currentAccount" | "accountOverride" | "model" | "effort" | "mode" | "checkout" | "branch" | "source"
>;

/** `code`: a value that reads as code (model name, ref, id), set in monospace. */
export type TaskFactValue =
  | { kind: "text"; text: string; code?: boolean }
  | { kind: "issue"; url: string; number: number };

export type TaskFact = { label: string; value: TaskFactValue };

/** What the model and effort rows show when the task picked none and no run reported one. */
export const DEFAULT_FACT = "default";

/** The model the CLI reported when the task's latest run started, or null before any run reported one. */
export function latestReportedModel(items: readonly LiveItem[] | undefined): string | null {
  if (!items) return null;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item?.type === "init" && item.model.trim()) return item.model.trim();
  }
  return null;
}

/**
 * The facts under a task's title, in table order. A fact that is not set has no row, except model and
 * effort, which always have one (the reported model, else the pick, else "default").
 * The label "from" is the issue link; every other value is plain text.
 */
export function taskFacts(
  task: TaskFactsSource,
  repoName: (id: string) => string,
  reportedModel: string | null = null,
): TaskFact[] {
  const text = (label: string, value: string, code = false): TaskFact => ({
    label,
    value: { kind: "text", text: value, ...(code ? { code } : {}) },
  });
  const facts: TaskFact[] = [text("repo", repoName(task.repo))];
  if (task.extraRepos.length > 0) {
    facts.push(text("also", task.extraRepos.map((x) => repoName(x.repo)).join(", ")));
  }
  if (task.currentAccount) facts.push(text("account", task.currentAccount));
  if (task.accountOverride) facts.push(text("override", task.accountOverride));
  facts.push(text("model", reportedModel ?? task.model ?? DEFAULT_FACT, true));
  facts.push(text("effort", task.effort ?? DEFAULT_FACT));
  if (task.mode !== "auto") facts.push(text("mode", task.mode));
  if (task.checkout) {
    facts.push(text("started on", `${task.checkout.ref}@${task.checkout.commit.slice(0, 7)}`, true));
  }
  if (!task.checkout && task.branch) facts.push(text("old branch", task.branch.name, true));
  if (task.source) {
    facts.push({
      label: "from",
      value: { kind: "issue", url: task.source.url, number: task.source.number },
    });
  }
  facts.push(text("id", task.id, true));
  return facts;
}
