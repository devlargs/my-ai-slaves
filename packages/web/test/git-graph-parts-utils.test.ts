import type {
  CommitFile,
  GitHistory,
  LocalBranch,
  PullRequestSummary,
  RemoteBranch,
  RepoGraph,
  StashEntry,
  WorkingChanges,
} from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  canCommitWip,
  commitButtonLabel,
  emptyDiffMessage,
  filePosition,
  mergeKey,
  sectionAllLabel,
  singleLine,
  wipCounts,
} from "../src/components/git-graph/details.utils";
import { splitPath, statusCounts, toggleKey } from "../src/components/git-graph/files.utils";
import {
  fieldsReady,
  initialValues,
  refMenuModel,
  shortRef,
  toggleHidden,
  togglePinned,
  toggleSolo,
  trimValues,
} from "../src/components/git-graph/menu.utils";
import { avatarUrl, refPillTitle, splitRefGroups } from "../src/components/git-graph/rows.utils";
import {
  branchSyncLabel,
  branchSyncTitle,
  filterLocal,
  filterPulls,
  filterQuery,
  filterRemote,
  filterStashes,
  groupRemotes,
  hasSync,
  hiddenStashCount,
  isHiddenRef,
  pullRowTitle,
} from "../src/components/git-graph/sidebar.utils";
import { parsePullMode, popTitle, pushTitle, redoTitle, stashTitleFor, undoTitle } from "../src/components/git-graph/toolbar.utils";
import type { GraphView, RefGroup } from "../src/components/git-graph/view-state";

const file = (path: string, status: CommitFile["status"] = "M"): CommitFile => ({ path, status, oldPath: null }) as CommitFile;
const local = (name: string, extra: Partial<LocalBranch> = {}): LocalBranch => ({
  name,
  commit: "c1",
  current: false,
  upstream: null,
  ahead: 0,
  behind: 0,
  gone: false,
  ...extra,
});
const remote = (remoteName: string, name: string, commit = "c2"): RemoteBranch => ({ remote: remoteName, name, ref: `${remoteName}/${name}`, commit });
const stash = (hash: string, message = `On main: ${hash}`): StashEntry => ({ hash, index: 0, message }) as StashEntry;
const view = (over: Partial<GraphView> = {}): GraphView => ({ hidden: [], solo: [], hiddenStashes: [], pinned: null, ...over });
const group = (over: Partial<RefGroup>): RefGroup => ({ kind: "branch", name: "main", head: false, local: true, remotes: [], ...over }) as RefGroup;
const pr = (over: Partial<PullRequestSummary> = {}): PullRequestSummary =>
  ({ number: 7, title: "Fix login", author: "ana", head: "fix/login", base: "main", fork: false, headOwner: null, draft: false, review: null, url: "u", ...over }) as PullRequestSummary;
const changes = (over: Partial<WorkingChanges> = {}): WorkingChanges =>
  ({ head: "main", staged: [], unstaged: [], conflicted: [], stagedPatch: "", unstagedPatch: "", conflictedPatch: "", merge: null, ...over }) as WorkingChanges;

describe("files.utils", () => {
  it("toggleKey adds a missing key and removes a present one, without touching the input", () => {
    const start = new Set(["a"]);
    expect([...toggleKey(start, "b")]).toEqual(["a", "b"]);
    expect([...toggleKey(start, "a")]).toEqual([]);
    expect([...start]).toEqual(["a"]);
  });
  it("splitPath keeps the folder's trailing slash, null at the top level", () => {
    expect(splitPath("src/lib/a.ts")).toEqual({ dir: "src/lib/", name: "a.ts" });
    expect(splitPath("README.md")).toEqual({ dir: null, name: "README.md" });
  });
  it("statusCounts counts per status in first-seen order", () => {
    expect(statusCounts([file("a", "M"), file("b", "A"), file("c", "M")])).toEqual([
      ["M", 2],
      ["A", 1],
    ]);
    expect(statusCounts([])).toEqual([]);
  });
});

describe("toolbar.utils", () => {
  it("parsePullMode accepts a known mode and falls back to pull-ff", () => {
    expect(parsePullMode("fetch")).toBe("fetch");
    expect(parsePullMode("nonsense")).toBe("pull-ff");
    expect(parsePullMode(null)).toBe("pull-ff");
  });
  it("titles say what each button does, or why it can't", () => {
    const history = { undo: "commit x", redo: null } as GitHistory;
    expect(undoTitle(history)).toBe("Undo commit x");
    expect(redoTitle(history)).toBe("Nothing to redo");
    expect(undoTitle(null)).toBe("Nothing to undo");
    expect(pushTitle(null)).toBe("No branch is checked out, nothing to push");
    expect(pushTitle(local("main", { upstream: "origin/main" }))).toBe("Push main to origin/main");
    expect(pushTitle(local("feat"))).toBe("Push feat and set its upstream");
    expect(stashTitleFor(false)).toBe("No changes to stash");
    expect(popTitle(undefined)).toBe("No stashes to pop");
    expect(popTitle(stash("s", "On main: wip"))).toBe("Pop On main: wip");
  });
});

describe("rows.utils", () => {
  it("avatarUrl goes through the app's server", () => {
    expect(avatarUrl("abc", 48)).toBe("/api/avatars/abc?s=48");
  });
  it("refPillTitle describes the label", () => {
    expect(refPillTitle(group({ kind: "tag", name: "v1" }))).toBe("Tag v1");
    expect(refPillTitle(group({ kind: "detached" }))).toBe("Detached HEAD");
    expect(refPillTitle(group({ head: true, local: true, remotes: ["origin"] }))).toBe("checked out · local · on origin");
  });
  it("splitRefGroups shows the first label plus a tag, and folds the rest", () => {
    const a = group({ name: "a" });
    const b = group({ name: "b" });
    const t = group({ kind: "tag", name: "v1" });
    expect(splitRefGroups([a, b, t])).toEqual({ shown: [a, t], rest: [b] });
    expect(splitRefGroups([t, a])).toEqual({ shown: [t], rest: [a] });
    expect(splitRefGroups([])).toEqual({ shown: [], rest: [] });
  });
});

describe("menu.utils", () => {
  it("shortRef cuts the middle out of a long name", () => {
    expect(shortRef("main")).toBe("main");
    const cut = shortRef("a".repeat(20) + "b".repeat(20), 11);
    expect(cut).toBe("aaaaa…bbbbb");
    expect(cut).toHaveLength(11);
  });
  it("refMenuModel works out the current branch, labels and view state", () => {
    const graph = {
      commits: [],
      local: [local("main", { current: true, commit: "h" }), local("feat", { upstream: "origin/feat" })],
      remote: [remote("upstream", "feat"), remote("origin", "feat")],
    } as unknown as RepoGraph;
    const m = refMenuModel({ commit: "abcdef123", local: "feat", remotes: ["origin/feat"] }, graph, view({ hidden: ["feat", "origin/feat"] }));
    expect(m).toMatchObject({
      name: "feat",
      here: "main",
      headCommit: "h",
      isCurrent: false,
      short: "abcdef1",
      keys: ["feat", "origin/feat"],
      hidden: true,
      soloed: false,
      pinned: false,
      remoteRefs: ["upstream/feat", "origin/feat"],
      defaultRemote: "origin",
    });
    expect(m.local?.upstream).toBe("origin/feat");
  });
  it("toggles Hide, Solo and Pin on the target's refs", () => {
    const keys = ["feat", "origin/feat"];
    expect(toggleHidden(view({ solo: ["feat", "x"] }), keys, false)).toMatchObject({ hidden: keys, solo: ["x"] });
    expect(toggleHidden(view({ hidden: [...keys, "y"] }), keys, true).hidden).toEqual(["y"]);
    expect(toggleSolo(view({ hidden: ["feat"] }), keys, false)).toMatchObject({ solo: keys, hidden: [] });
    expect(toggleSolo(view({ solo: keys }), keys, true).solo).toEqual([]);
    expect(togglePinned(view(), keys, false).pinned).toBe("feat");
    expect(togglePinned(view({ pinned: "feat" }), keys, true).pinned).toBeNull();
  });
  it("dialog values start from the fields, need the required ones, and are trimmed", () => {
    const fields = [{ key: "name", label: "Name", initial: "x" }, { key: "msg", label: "Message", optional: true }];
    expect(initialValues(fields)).toEqual({ name: "x", msg: "" });
    expect(initialValues(undefined)).toEqual({});
    expect(fieldsReady(fields, { name: "  ", msg: "" })).toBe(false);
    expect(fieldsReady(fields, { name: "a", msg: "" })).toBe(true);
    expect(trimValues({ a: " b " })).toEqual({ a: "b" });
  });
});

describe("sidebar.utils", () => {
  it("isHiddenRef: soloing hides everything else", () => {
    expect(isHiddenRef(view({ hidden: ["a"] }), "a")).toBe(true);
    expect(isHiddenRef(view({ solo: ["b"] }), "a")).toBe(true);
    expect(isHiddenRef(view({ solo: ["a"], hidden: ["a"] }), "a")).toBe(false);
  });
  it("filters branches, stashes and pull requests by the query", () => {
    const q = filterQuery("  FEAT ");
    expect(q).toBe("feat");
    expect(filterLocal([local("main"), local("feat/x")], q).map((b) => b.name)).toEqual(["feat/x"]);
    expect(filterRemote([remote("origin", "feat"), remote("origin", "main")], q).map((b) => b.ref)).toEqual(["origin/feat"]);
    expect(filterStashes([stash("a", "feat wip"), stash("b", "feat other"), stash("c")], ["b"], q).map((s) => s.hash)).toEqual(["a"]);
    expect(hiddenStashCount([stash("a"), stash("b")], ["b", "gone"])).toBe(1);
    expect(filterPulls([pr(), pr({ number: 8, title: "Other", head: "other" })], "#8").map((p) => p.number)).toEqual([8]);
    expect(filterPulls([pr()], "")).toHaveLength(1);
  });
  it("groupRemotes groups by remote, as trees", () => {
    const groups = groupRemotes([remote("origin", "a"), remote("fork", "b"), remote("origin", "c")]);
    expect(groups.map((g) => [g.name, g.tree.map((n) => n.name)])).toEqual([
      ["origin", ["a", "c"]],
      ["fork", ["b"]],
    ]);
  });
  it("pullRowTitle explains the branch, review and why it opens GitHub", () => {
    expect(pullRowTitle(pr({ review: "APPROVED", draft: true }), { ref: "origin/fix/login", commit: "c" })).toBe(
      "#7 Fix login\nfix/login → main, by ana (draft), approved",
    );
    expect(pullRowTitle(pr({ fork: true, headOwner: "bob" }), null)).toBe(
      "#7 Fix login\nbob:fix/login → main, by ana\nFrom a fork: click to open it on GitHub",
    );
  });
  it("branch sync label and title", () => {
    expect(hasSync(local("a"))).toBe(false);
    expect(branchSyncLabel(local("a", { ahead: 2, behind: 1 }))).toBe("2↑ 1↓");
    expect(branchSyncLabel(local("a", { gone: true }))).toBe("gone");
    expect(branchSyncTitle(local("a", { ahead: 1, upstream: "origin/a" }))).toBe("1 ahead, 0 behind origin/a");
  });
});

describe("details.utils", () => {
  it("wipCounts counts distinct files, staged and conflicts", () => {
    expect(wipCounts(null)).toEqual({ total: 0, staged: 0, conflicts: 0 });
    expect(wipCounts(changes({ staged: [file("a")], unstaged: [file("a"), file("b")], conflicted: [file("c")] }))).toEqual({
      total: 3,
      staged: 1,
      conflicts: 1,
    });
  });
  it("mergeKey identifies a merge", () => {
    expect(mergeKey(null)).toBeNull();
    expect(mergeKey({ ref: "x", summary: "Merge x", description: "" })).toBe("x\nMerge x");
  });
  it("canCommitWip needs a summary, no conflicts and something to commit", () => {
    const base = { busy: false, summary: "msg", conflicts: 0, staged: 1, amend: false, merging: false };
    expect(canCommitWip(base)).toBe(true);
    expect(canCommitWip({ ...base, summary: " " })).toBe(false);
    expect(canCommitWip({ ...base, conflicts: 1 })).toBe(false);
    expect(canCommitWip({ ...base, busy: true })).toBe(false);
    expect(canCommitWip({ ...base, staged: 0 })).toBe(false);
    expect(canCommitWip({ ...base, staged: 0, amend: true })).toBe(true);
    expect(canCommitWip({ ...base, staged: 0, merging: true })).toBe(true);
  });
  it("labels", () => {
    expect(singleLine("a\r\nb\nc")).toBe("a b c");
    expect(sectionAllLabel("conflicted")).toBe("Mark All Resolved");
    expect(sectionAllLabel("unstaged")).toBe("Stage All Changes");
    expect(sectionAllLabel("staged")).toBe("Unstage All Changes");
    expect(commitButtonLabel(1, 3, false)).toBe("Resolve Conflicts to Commit");
    expect(commitButtonLabel(0, 0, false)).toBe("Stage Changes to Commit");
    expect(commitButtonLabel(0, 0, true)).toBe("Amend Previous Commit");
    expect(commitButtonLabel(0, 1, false)).toBe("Commit Changes to 1 File");
    expect(commitButtonLabel(0, 2, false)).toBe("Commit Changes to 2 Files");
    expect(emptyDiffMessage(true, true)).toBe("This diff couldn't be read.");
    expect(emptyDiffMessage(false, true)).toBe("Too large to show: the diff is over the size limit.");
    expect(emptyDiffMessage(false, undefined)).toBe("No text changes in this file (mode change or empty file).");
  });
  it("filePosition finds the file and its neighbours", () => {
    const files = [file("a"), file("b"), file("c")];
    expect(filePosition(files, "b")).toEqual({ index: 1, prev: files[0], next: files[2] });
    expect(filePosition(files, "a").prev).toBeUndefined();
  });
});
