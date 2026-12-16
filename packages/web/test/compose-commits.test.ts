import type { CommitFile, WorkingChanges } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { canComposeCommits, composeStep } from "../src/components/git-graph/compose-commits";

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

describe("composeStep", () => {
  it("keeps waiting while it composes or the status can't be read", () => {
    expect(composeStep({ composing: true, error: null })).toEqual({ kind: "wait" });
    expect(composeStep(null)).toEqual({ kind: "wait" });
  });

  it("is done once it no longer composes, with the run's error if it failed", () => {
    expect(composeStep({ composing: false, error: null })).toEqual({ kind: "done", error: null });
    expect(composeStep({ composing: false, error: "boom" })).toEqual({ kind: "done", error: "boom" });
  });
});
