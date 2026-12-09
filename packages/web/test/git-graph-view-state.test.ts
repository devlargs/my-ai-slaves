import type { GraphCommit, PullRequestSummary, RepoGraph, StashEntry } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { workingLabel, outcomeLabel } from "@/components/git-graph/action-labels";
import { stashCommit, stashLabel, stashRowLabel, withStashes } from "@/components/git-graph/stashes";
import { buildTree, compactTree } from "@/components/git-graph/tree";
import {
  pullBranch,
  groupRefs,
  storedView,
  targetKeys,
  targetName,
  viewKey,
  visibleCommits,
} from "@/components/git-graph/view-state";
import { memoryStorage } from "./memory-storage";

const storage = memoryStorage();

const c = (hash: string, parents: string[] = [], refs: string[] = []): GraphCommit => ({
  hash,
  parents,
  author: "a",
  email: "a@example.com",
  avatar: "",
  date: "2026-01-01T00:00:00Z",
  subject: hash,
  refs,
});

function graph(commits: GraphCommit[], local: [string, string][], remote: [string, string, string][] = []): RepoGraph {
  return {
    commits,
    head: "main",
    more: false,
    local: local.map(([name, commit]) => ({ name, commit, current: name === "main", upstream: null, ahead: 0, behind: 0, gone: false })),
    remote: remote.map(([r, name, commit]) => ({ remote: r, name, ref: `${r}/${name}`, commit })),
    wip: null,
  } as unknown as RepoGraph;
}

describe("groupRefs", () => {
  it("shows a branch once when it is local and on remotes, the checked-out one first", () => {
    const remotes = new Map([["origin/main", { remote: "origin", name: "main", ref: "origin/main", commit: "a" }]]);
    const groups = groupRefs(["tag: v1.0", "origin/main", "origin/HEAD", "feature", "HEAD -> main"], remotes);
    expect(groups.map((g) => [g.name, g.kind])).toEqual([
      ["main", "branch"],
      ["feature", "branch"],
      ["v1.0", "tag"],
    ]);
    expect(groups[0]).toMatchObject({ local: true, head: true, remotes: ["origin"] });
  });

  it("marks a detached HEAD", () => {
    expect(groupRefs(["HEAD"], new Map())).toEqual([{ name: "HEAD", kind: "detached", local: true, remotes: [], head: true }]);
  });
});

describe("buildTree", () => {
  it("splits names into folders, folders first, then by name", () => {
    const tree = buildTree(["main", "fix/b", "fix/a", "zeta"], (s) => s);
    expect(tree.map((n) => n.name)).toEqual(["fix", "main", "zeta"]);
    expect(tree[0]!.item).toBeUndefined();
    expect(tree[0]!.children.map((n) => [n.path, n.item])).toEqual([
      ["fix/a", "fix/a"],
      ["fix/b", "fix/b"],
    ]);
  });

  it("keeps a branch named like a folder as its own leaf", () => {
    const tree = buildTree(["fix", "fix/a"], (s) => s);
    expect(tree.map((n) => [n.name, n.item ?? null])).toEqual([
      ["fix", null],
      ["fix", "fix"],
    ]);
  });
});

describe("compactTree", () => {
  const names = (nodes: ReturnType<typeof compactTree<string>>): unknown =>
    nodes.map((n) => (n.item !== undefined ? n.name : { [n.name]: names(n.children) }));

  it("joins a folder holding only one folder into one row", () => {
    const tree = compactTree(
      buildTree(["openspec/changes/x/specs/a/spec.md", "openspec/changes/x/specs/b/spec.md", "package.json"], (s) => s),
    );
    expect(names(tree)).toEqual([{ "openspec/changes/x/specs": [{ a: ["spec.md"] }, { b: ["spec.md"] }] }, "package.json"]);
    expect(tree[0]!.path).toBe("openspec/changes/x/specs");
  });

  it("keeps a folder that also holds a file", () => {
    const tree = compactTree(buildTree(["src/index.ts", "src/lib/a.ts"], (s) => s));
    expect(names(tree)).toEqual([{ src: [{ lib: ["a.ts"] }, "index.ts"] }]);
  });
});

describe("stashes", () => {
  const st = { index: 0, hash: "s1", base: "a", message: "WIP on main: 59bf2b5 Merge x", date: "d", author: "n", email: "e", avatar: "v" } as StashEntry;
  it("labels them as GitKraken does", () => {
    expect(stashLabel(st)).toBe("59bf2b5 Merge x");
    expect(stashLabel({ ...st, message: "On main: my message" })).toBe("my message");
    expect(stashLabel({ ...st, message: "custom" })).toBe("custom");
  });
  it("turns one into a commit row on its base", () => {
    expect(stashCommit(st)).toMatchObject({ hash: "s1", parents: ["a"], subject: st.message, refs: [] });
    expect(stashCommit({ ...st, base: "" }).parents).toEqual([]);
  });
});

describe("stash rows", () => {
  const at = (hash: string, date: string, parents: string[] = []) => ({ ...c(hash, parents), date });
  const st = (hash: string, base: string, date: string, index = 0) =>
    ({ index, hash, base, message: "WIP on main: abc x", date, author: "n", email: "e", avatar: "" }) as StashEntry;
  const commits = [at("d", "2026-01-04T00:00:00Z", ["c"]), at("c", "2026-01-03T00:00:00Z", ["b"]), at("b", "2026-01-02T00:00:00Z", ["a"]), at("a", "2026-01-01T00:00:00Z")];
  const order = (list: GraphCommit[]) => list.map((x) => x.hash);

  it("labels a plain stash by its branch, else by its message", () => {
    expect(stashRowLabel(st("s", "a", ""))).toBe("WIP on main");
    expect(stashRowLabel({ ...st("s", "a", ""), message: "On main: my message" })).toBe("my message");
  });
  it("puts each stash among the commits by date, never below its commit", () => {
    expect(order(withStashes(commits, [st("s", "a", "2026-01-02T12:00:00Z")]))).toEqual(["d", "c", "s", "b", "a"]);
    // Dated before its commit (clock skew): still right above it.
    expect(order(withStashes(commits, [st("s", "b", "2025-12-01T00:00:00Z")]))).toEqual(["d", "c", "s", "b", "a"]);
    // Newer than everything: at the top.
    expect(order(withStashes(commits, [st("s", "c", "2026-02-01T00:00:00Z")]))).toEqual(["s", "d", "c", "b", "a"]);
  });
  it("keeps newest-first order for stashes in the same place and skips hidden or unloaded ones", () => {
    const two = [st("s0", "a", "2026-01-01T12:00:00Z", 0), st("s1", "a", "2026-01-01T06:00:00Z", 1)];
    expect(order(withStashes(commits, two))).toEqual(["d", "c", "b", "s0", "s1", "a"]);
    expect(order(withStashes(commits, two, ["s0"]))).toEqual(["d", "c", "b", "s1", "a"]);
    expect(order(withStashes(commits, [st("s", "zz", "2026-01-01T12:00:00Z")]))).toEqual(["d", "c", "b", "a"]);
  });
});

describe("menu targets", () => {
  it("names a label by its local branch, else its first remote", () => {
    expect(targetName({ commit: "a", local: "main", remotes: ["origin/main"] })).toBe("main");
    expect(targetName({ commit: "a", local: null, remotes: ["origin/x"] })).toBe("origin/x");
    expect(targetName({ commit: "a", local: null, remotes: [] })).toBeNull();
    expect(targetKeys({ commit: "a", local: "main", remotes: ["origin/main"] })).toEqual(["main", "origin/main"]);
  });
});

describe("storedView", () => {
  it("reads the saved view and drops anything malformed", () => {
    expect(storedView("r1")).toEqual({ hidden: [], solo: [], pinned: null, hiddenStashes: [] });
    storage.set(viewKey("r1"), JSON.stringify({ hidden: ["a", 3], solo: "x", pinned: "main", hiddenStashes: ["s"] }));
    expect(storedView("r1")).toEqual({ hidden: ["a"], solo: [], pinned: "main", hiddenStashes: ["s"] });
    storage.set(viewKey("r1"), "{not json");
    expect(storedView("r1")).toEqual({ hidden: [], solo: [], pinned: null, hiddenStashes: [] });
  });
});

describe("visibleCommits", () => {
  // main: m2 → m1 → base; feature: f1 → base; v1 tag on t1 → base.
  const commits = [c("m2", ["m1"], ["HEAD -> main"]), c("f1", ["base"]), c("t1", ["base"], ["tag: v1"]), c("m1", ["base"]), c("base")];
  const g = graph(commits, [
    ["main", "m2"],
    ["feature", "f1"],
  ], [["origin", "feature", "f1"]]);
  const hashes = (list: GraphCommit[]) => list.map((x) => x.hash);
  const view = { hidden: [], solo: [], pinned: null, hiddenStashes: [] };

  it("shows everything when nothing is hidden or soloed", () => {
    expect(visibleCommits(g, view)).toBe(commits);
  });

  it("hides a branch (with its remote copy) but keeps tags and HEAD", () => {
    expect(hashes(visibleCommits(g, { ...view, hidden: ["feature", "origin/feature"] }))).toEqual(["m2", "t1", "m1", "base"]);
  });

  it("solos a branch: only what it reaches", () => {
    expect(hashes(visibleCommits(g, { ...view, solo: ["feature"] }))).toEqual(["f1", "base"]);
  });
});

describe("workingLabel", () => {
  it("names the branch a menu action works on", () => {
    expect(workingLabel({ op: "checkout", ref: "feature" })).toBe("Checking out feature…");
    expect(workingLabel({ op: "merge", ref: "origin/main" })).toBe("Merging origin/main…");
    expect(workingLabel({ op: "stash-apply", pop: true })).toBe("Popping stash…");
  });

  it("covers the toolbar actions and falls back for the rest", () => {
    expect(workingLabel("pull")).toBe("Pulling…");
    expect(workingLabel({ op: "stash-rename" })).toBe("Working…");
  });
});

describe("pullBranch", () => {
  const pr = (head: string, fork = false): PullRequestSummary => ({
    number: 1,
    title: "t",
    author: "a",
    head,
    base: "main",
    fork,
    headOwner: null,
    draft: false,
    review: null,
    url: "u",
    updatedAt: "2026-11-01T00:00:00Z",
  });
  const g = graph([], [["feat/x", "l1"]], [["upstream", "feat/y", "u1"], ["origin", "feat/y", "o1"], ["origin", "feat/x", "o2"]]);

  it("prefers the local branch, then origin's", () => {
    expect(pullBranch(g, pr("feat/x"))).toEqual({ ref: "feat/x", commit: "l1" });
    expect(pullBranch(g, pr("feat/y"))).toEqual({ ref: "origin/feat/y", commit: "o1" });
  });

  it("is null for a fork's branch or one that isn't here", () => {
    expect(pullBranch(g, pr("feat/x", true))).toBeNull();
    expect(pullBranch(g, pr("nope"))).toBeNull();
  });
});

describe("outcomeLabel", () => {
  it("names what worked, and what failed", () => {
    expect(outcomeLabel("pull", true)).toBe("Pulled");
    expect(outcomeLabel("pull", false)).toBe("Pull failed");
    expect(outcomeLabel({ op: "push", branch: "main" }, true)).toBe("Pushed main");
    expect(outcomeLabel({ op: "create-branch", name: "feat/x" }, true)).toBe("Created branch feat/x");
    expect(outcomeLabel({ op: "rebase", ref: "origin/main" }, true)).toBe("Rebased onto origin/main");
    expect(outcomeLabel({ op: "interactive-rebase" }, false)).toBe("Rebase failed");
    expect(outcomeLabel({ op: "merge", ref: "dev" }, false)).toBe("Merge Failed");
    expect(outcomeLabel({ op: "stash-apply", pop: true }, true)).toBe("Stash popped");
    expect(outcomeLabel({ op: "reset", mode: "hard" }, true)).toBe("Reset (hard)");
    expect(outcomeLabel({ op: "something-new" }, false)).toBe("Failed");
  });
});
