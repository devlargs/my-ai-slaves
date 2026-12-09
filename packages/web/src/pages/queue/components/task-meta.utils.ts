import type { TaskView } from "@my-ai-slaves/shared";

/** The task fields the facts table reads. */
export type TaskFactsSource = Pick<
  TaskView,
  "id" | "repo" | "extraRepos" | "currentAccount" | "accountOverride" | "model" | "effort" | "mode" | "checkout" | "branch" | "source"
>;

export type TaskFactValue = { kind: "text"; text: string } | { kind: "issue"; url: string; number: number };

export type TaskFact = { label: string; value: TaskFactValue };

/**
 * The facts under a task's title, in table order. A fact that is not set has no row.
 * The label "from" is the issue link; every other value is plain text.
 */
export function taskFacts(task: TaskFactsSource, repoName: (id: string) => string): TaskFact[] {
  const text = (label: string, value: string): TaskFact => ({ label, value: { kind: "text", text: value } });
  const facts: TaskFact[] = [text("repo", repoName(task.repo))];
  if (task.extraRepos.length > 0) {
    facts.push(text("also", task.extraRepos.map((x) => repoName(x.repo)).join(", ")));
  }
  if (task.currentAccount) facts.push(text("account", task.currentAccount));
  if (task.accountOverride) facts.push(text("override", task.accountOverride));
  if (task.model) facts.push(text("model", task.model));
  if (task.effort) facts.push(text("effort", task.effort));
  if (task.mode !== "auto") facts.push(text("mode", task.mode));
  if (task.checkout) {
    facts.push(text("started on", `${task.checkout.ref}@${task.checkout.commit.slice(0, 7)}`));
  }
  if (!task.checkout && task.branch) facts.push(text("old branch", task.branch.name));
  if (task.source) {
    facts.push({
      label: "from",
      value: { kind: "issue", url: task.source.url, number: task.source.number },
    });
  }
  facts.push(text("id", task.id));
  return facts;
}
