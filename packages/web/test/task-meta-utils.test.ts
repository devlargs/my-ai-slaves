import { describe, expect, it } from "vitest";
import { type TaskFactsSource, taskFacts } from "../src/pages/queue/components/task-meta.utils";

const names: Record<string, string> = { "repo-a": "my-ai-slaves", "repo-b": "ai-worker" };
const repoName = (id: string): string => names[id] ?? id;

const base = {
  id: "task_0745_i-m-thinking",
  repo: "repo-a",
  extraRepos: [],
  currentAccount: null,
  accountOverride: null,
  model: null,
  effort: null,
  mode: "auto",
  checkout: null,
  branch: null,
  source: null,
} as unknown as TaskFactsSource;

const labels = (task: TaskFactsSource): string[] => taskFacts(task, repoName).map((fact) => fact.label);
const textOf = (task: TaskFactsSource, label: string): string | undefined => {
  const fact = taskFacts(task, repoName).find((f) => f.label === label);
  return fact?.value.kind === "text" ? fact.value.text : undefined;
};

describe("taskFacts", () => {
  it("shows only the id and repo for a plain task, id last", () => {
    expect(labels(base)).toEqual(["repo", "id"]);
    expect(textOf(base, "repo")).toBe("my-ai-slaves");
    expect(textOf(base, "id")).toBe("task_0745_i-m-thinking");
  });

  it("lists the facts in the order repo, also, account, override, model, effort, mode, started on, old branch, from, id", () => {
    const task = {
      ...base,
      extraRepos: [{ repo: "repo-b" }],
      currentAccount: "personal_claude",
      accountOverride: "work",
      model: "opus",
      effort: "high",
      mode: "plan",
      checkout: { ref: "main", commit: "c89a0d5ffff" },
      source: { url: "https://github.com/x/y/issues/7", number: 7 },
    } as unknown as TaskFactsSource;
    expect(labels(task)).toEqual([
      "repo",
      "also",
      "account",
      "override",
      "model",
      "effort",
      "mode",
      "started on",
      "from",
      "id",
    ]);
  });

  it("joins the names of the other repos under 'also'", () => {
    const task = { ...base, extraRepos: [{ repo: "repo-b" }, { repo: "repo-z" }] } as unknown as TaskFactsSource;
    expect(textOf(task, "also")).toBe("ai-worker, repo-z");
  });

  it("leaves out every fact that is not set", () => {
    expect(labels({ ...base, currentAccount: null, model: null, effort: null })).toEqual(["repo", "id"]);
  });

  it("shows the mode only when it is not auto", () => {
    expect(labels({ ...base, mode: "auto" } as unknown as TaskFactsSource)).not.toContain("mode");
    expect(labels({ ...base, mode: "plan" } as unknown as TaskFactsSource)).toContain("mode");
  });

  it("shows the checkout as ref@short commit under 'started on'", () => {
    const task = { ...base, checkout: { ref: "feature/x", commit: "c89a0d5ffff" } } as unknown as TaskFactsSource;
    expect(textOf(task, "started on")).toBe("feature/x@c89a0d5");
  });

  it("shows the old branch only when there is no checkout", () => {
    const withBranch = { ...base, branch: { name: "old/one" } } as unknown as TaskFactsSource;
    expect(textOf(withBranch, "old branch")).toBe("old/one");
    const withCheckout = {
      ...withBranch,
      checkout: { ref: "main", commit: "abcdef1234" },
    } as unknown as TaskFactsSource;
    expect(labels(withCheckout)).not.toContain("old branch");
  });

  it("gives the issue as a link fact, not text", () => {
    const task = {
      ...base,
      source: { url: "https://github.com/x/y/issues/7", number: 7 },
    } as unknown as TaskFactsSource;
    const from = taskFacts(task, repoName).find((f) => f.label === "from");
    expect(from?.value).toEqual({ kind: "issue", url: "https://github.com/x/y/issues/7", number: 7 });
  });
});
