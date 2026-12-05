import { CreateTaskRequest, type CommitFile, type WorkingChanges } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { COMPOSE_COMMITS_MESSAGE, canComposeCommits, composeCommitsTask } from "../src/components/git-graph/compose-commits";

const file = (path: string): CommitFile => ({ path, status: "M" }) as CommitFile;
const wip = (over: Partial<WorkingChanges> = {}): WorkingChanges =>
  ({
    head: "main",
    staged: [],
    unstaged: [],
    conflicted: [],
    stagedPatch: "",
    unstagedPatch: "",
    conflictedPatch: "",
    merge: null,
    ...over,
  }) as WorkingChanges;

describe("canComposeCommits", () => {
  it("needs at least one staged file", () => {
    expect(canComposeCommits(wip({ unstaged: [file("a.ts")] }), false)).toBe(false);
    expect(canComposeCommits(wip({ staged: [file("a.ts")], unstaged: [file("b.ts")] }), false)).toBe(true);
  });

  it("is off while loading, busy, merging or conflicted", () => {
    const staged = [file("a.ts")];
    expect(canComposeCommits(null, false)).toBe(false);
    expect(canComposeCommits(wip({ staged }), true)).toBe(false);
    expect(canComposeCommits(wip({ staged, conflicted: [file("b.ts")] }), false)).toBe(false);
    expect(
      canComposeCommits(wip({ staged, merge: { ref: "feature", summary: "Merge branch 'feature'", description: "" } } as Partial<WorkingChanges>), false),
    ).toBe(false);
  });
});

describe("composeCommitsTask", () => {
  it("queues a valid Auto task on the repo's chain with no repo prompts", () => {
    const req = composeCommitsTask("repo-1");
    expect(CreateTaskRequest.parse(req)).toEqual(req);
    expect(req).toMatchObject({ repo: "repo-1", accountOverride: null, mode: "auto", repoPromptIds: [], extraRepos: [] });
  });

  it("says everything in the visible message, titled by its first line", () => {
    const req = composeCommitsTask("repo-1");
    expect(req.message).toBe(COMPOSE_COMMITS_MESSAGE);
    expect(req.message.split("\n")[0]).toBe("Compose the staged changes into commits");
    expect(req.message).toContain("git diff --cached");
    expect(req.message).toContain("keep the unstaged and untracked changes uncommitted");
    expect(req.message).toContain("Don't push");
  });
});
