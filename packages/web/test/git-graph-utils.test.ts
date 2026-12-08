import type { CommitFile, GraphCommit, LocalBranch, RemoteBranch, RepoGraph, StashEntry, WorkingChanges } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  currentLocalBranch,
  errorMessage,
  followWipFile,
  graphLayout,
  graphSummary,
  groupCheckoutRef,
  groupMenuTarget,
  headCommit,
  headRowIndex,
  hideStash,
  indexPaths,
  isHeadRef,
  listHeight,
  localBranchInTheWay,
  paneClass,
  rowOf,
  scrollTopToShow,
  shortHead,
  stashTitle,
  visibleRange,
  wipFileActionLabel,
  wipPatch,
} from "../src/components/git-graph/git-graph.utils";
import { OVERSCAN, ROW, WIP } from "../src/components/git-graph/layout";
import type { GraphView, RefGroup } from "../src/components/git-graph/view-state";

const commit = (hash: string, parents: string[] = [], refs: string[] = []): GraphCommit => ({
  hash,
  parents,
  author: "A",
  email: "a@example.com",
  avatar: "",
  date: "2026-01-01T00:00:00Z",
  subject: hash,
  refs,
});

const local = (name: string, commitHash: string, extra: Partial<LocalBranch> = {}): LocalBranch =>
  ({ name, commit: commitHash, current: false, upstream: null, ahead: 0, behind: 0, ...extra }) as LocalBranch;
const remote = (ref: string, name: string, commitHash: string): RemoteBranch => ({ ref, name, commit: commitHash }) as RemoteBranch;
const stash = (hash: string, index = 0): StashEntry => ({ hash, index, message: `On main: ${hash}` }) as StashEntry;

const graph = (over: Partial<RepoGraph> = {}): RepoGraph =>
  ({
    head: "main",
    commits: [],
    local: [],
    remote: [],
    tags: [],
    stashes: [],
    more: false,
    wip: null,
    history: null,
    ...over,
  }) as unknown as RepoGraph;

const view = (over: Partial<GraphView> = {}): GraphView => ({ hidden: [], solo: [], hiddenStashes: [], pinned: null, ...over }) as GraphView;

const wip = (over: Partial<WorkingChanges> = {}): WorkingChanges =>
  ({
    head: "main",
    staged: [],
    unstaged: [],
    conflicted: [],
    stagedPatch: "S",
    unstagedPatch: "U",
    conflictedPatch: "C",
    merge: null,
    truncated: false,
    ...over,
  }) as WorkingChanges;
const file = (path: string, oldPath?: string): CommitFile => ({ path, oldPath, status: "M" }) as CommitFile;

describe("head helpers", () => {
  it("recognises HEAD refs", () => {
    expect(isHeadRef("HEAD")).toBe(true);
    expect(isHeadRef("HEAD -> main")).toBe(true);
    expect(isHeadRef("origin/HEAD")).toBe(false);
    expect(isHeadRef("main")).toBe(false);
  });

  it("finds the checked-out commit and branch", () => {
    const commits = [commit("b", ["a"]), commit("a", [], ["HEAD -> main"])];
    expect(headCommit(commits)?.hash).toBe("a");
    expect(headCommit([commit("x")])).toBeUndefined();
    expect(currentLocalBranch(null)).toBeNull();
    expect(currentLocalBranch(graph({ local: [local("dev", "b"), local("main", "a", { current: true })] }))?.name).toBe("main");
  });
});

describe("graphLayout", () => {
  it("is empty without a graph", () => {
    expect(graphLayout(null, view()).rows).toEqual([]);
  });

  it("puts the WIP row on top of the checked-out commit when there are changes", () => {
    const g = graph({ commits: [commit("b", ["a"], ["HEAD -> main"]), commit("a")], wip: { staged: 1 } as unknown as RepoGraph["wip"] });
    const { rows } = graphLayout(g, view());
    expect(rows.map((r) => r.commit.hash)).toEqual([WIP, "b", "a"]);
    expect(rows[0]?.commit.parents).toEqual(["b"]);
    expect(headRowIndex(rows)).toBe(1);
  });

  it("leaves the WIP row out when there are no changes", () => {
    const g = graph({ commits: [commit("b", ["a"]), commit("a")] });
    expect(graphLayout(g, view()).rows.map((r) => r.commit.hash)).toEqual(["b", "a"]);
  });
});

describe("rows and scrolling", () => {
  it("falls back to the first row without a checked-out one", () => {
    expect(headRowIndex([])).toBe(0);
  });

  it("finds a commit's row, or the head row", () => {
    const index = new Map([["a", 3]]);
    expect(rowOf("a", index, 1)).toBe(3);
    expect(rowOf("zz", index, 1)).toBe(1);
    expect(rowOf(null, index, 1)).toBe(1);
  });

  it("renders the rows in view plus the overscan", () => {
    expect(visibleRange(0, 10 * ROW, 1000)).toEqual({ first: 0, last: 10 + OVERSCAN });
    expect(visibleRange(100 * ROW, 10 * ROW, 105)).toEqual({ first: 100 - OVERSCAN, last: 105 });
  });

  it("scrolls only when the row is out of view, centring it", () => {
    expect(scrollTopToShow(2, 0, 10 * ROW)).toBeNull();
    expect(scrollTopToShow(20, 0, 10 * ROW)).toBe(20 * ROW - 5 * ROW);
    expect(scrollTopToShow(0, 5 * ROW, 10 * ROW)).toBe(0);
  });

  it("leaves room for Load older commits", () => {
    expect(listHeight(10, false)).toBe(10 * ROW);
    expect(listHeight(10, true)).toBe(10 * ROW + 44);
  });
});

describe("WIP files", () => {
  it("follows an open file to the list it moved to, and closes it when it's gone", () => {
    const w = wip({ staged: [file("a.ts")] });
    expect(followWipFile(null, w)).toBeNull();
    expect(followWipFile({ section: "staged", path: "a.ts" }, w)).toEqual({ section: "staged", path: "a.ts" });
    expect(followWipFile({ section: "unstaged", path: "a.ts" }, w)).toEqual({ section: "staged", path: "a.ts" });
    expect(followWipFile({ section: "unstaged", path: "gone.ts" }, w)).toBeNull();
  });

  it("unstages both sides of a rename, stages only the new path", () => {
    expect(indexPaths(true, null)).toBeNull();
    expect(indexPaths(true, [file("new.ts", "old.ts")])).toEqual(["new.ts"]);
    expect(indexPaths(false, [file("new.ts", "old.ts"), file("new.ts")])).toEqual(["new.ts", "old.ts"]);
  });

  it("picks each list's patch and file action", () => {
    const w = wip();
    expect([wipPatch(w, "staged"), wipPatch(w, "unstaged"), wipPatch(w, "conflicted")]).toEqual(["S", "U", "C"]);
    expect(wipFileActionLabel("staged")).toBe("Unstage File");
    expect(wipFileActionLabel("unstaged")).toBe("Stage File");
    expect(wipFileActionLabel("conflicted")).toBe("Mark Resolved");
  });
});

describe("checkout", () => {
  it("asks first when the same-named local branch is elsewhere and not just behind", () => {
    const g = graph({ remote: [remote("origin/dev", "dev", "r")], local: [local("dev", "l", { upstream: "origin/other", ahead: 0 })] });
    expect(localBranchInTheWay(g, "origin/dev")).toEqual({ ref: "origin/dev", name: "dev" });
  });

  it("checks out straight away when the local branch is only behind, at the same commit, or missing", () => {
    const behind = graph({ remote: [remote("origin/dev", "dev", "r")], local: [local("dev", "l", { upstream: "origin/dev", ahead: 0 })] });
    expect(localBranchInTheWay(behind, "origin/dev")).toBeNull();
    const same = graph({ remote: [remote("origin/dev", "dev", "r")], local: [local("dev", "r")] });
    expect(localBranchInTheWay(same, "origin/dev")).toBeNull();
    expect(localBranchInTheWay(graph({ remote: [remote("origin/dev", "dev", "r")] }), "origin/dev")).toBeNull();
    expect(localBranchInTheWay(graph({ local: [local("dev", "l")] }), "dev")).toBeNull();
  });

  it("checks out a label's local branch, else its first remote", () => {
    const g = (over: Partial<RefGroup>): RefGroup => ({ name: "dev", kind: "branch", local: false, remotes: [], head: false, ...over });
    expect(groupCheckoutRef(g({ local: true, remotes: ["origin"] }))).toBe("dev");
    expect(groupCheckoutRef(g({ remotes: ["origin", "fork"] }))).toBe("origin/dev");
    expect(groupCheckoutRef(g({}))).toBeNull();
    expect(groupMenuTarget("abc", g({ local: true, remotes: ["origin"] }))).toEqual({ commit: "abc", local: "dev", remotes: ["origin/dev"] });
    expect(groupMenuTarget("abc", g({}))).toEqual({ commit: "abc", local: null, remotes: [] });
  });
});

describe("labels and view", () => {
  it("hides a stash and forgets stashes that are gone", () => {
    const next = hideStash(view({ hiddenStashes: ["old", "kept"] }), [stash("kept"), stash("new")], "new");
    expect(next.hiddenStashes).toEqual(["kept", "new"]);
    expect(hideStash(view({ hiddenStashes: ["old"] }), undefined, "x").hiddenStashes).toEqual(["x"]);
  });

  it("shortens a detached head, keeps a branch name", () => {
    expect(shortHead("a".repeat(40))).toBe("aaaaaaaaaa");
    expect(shortHead("main")).toBe("main");
  });

  it("summarises the graph", () => {
    expect(graphSummary(null)).toBe("Commit graph");
    expect(graphSummary(graph({ commits: [commit("a"), commit("b")] }))).toBe("2 commits · all branches");
    expect(graphSummary(graph({ commits: [commit("a")], more: true }))).toBe("1+ commits · all branches");
  });

  it("titles a stash row and hides other panes in a narrow window", () => {
    expect(stashTitle(stash("h", 2))).toBe("stash@{2}: On main: h");
    expect(paneClass("graph", "graph")).not.toContain("max-lg:hidden");
    expect(paneClass("graph", "details")).toContain("max-lg:hidden");
  });

  it("reads an error's message", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("plain")).toBe("plain");
  });
});
