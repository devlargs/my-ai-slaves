import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repo, StashEntry } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { RepoActions } from "../src/services/repo-actions";
import { RepoGit } from "../src/services/repo-git";
import { tempDir } from "./helpers";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const identity = { name: "Tester", email: "tester@example.com" };

async function commit(repo: string, file: string, message: string, content = `${message}\n`) {
  await writeFile(join(repo, file), content);
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", message);
  return sh(repo, "rev-parse", "HEAD");
}

async function newRepo(path?: string): Promise<{ path: string; repo: Repo }> {
  const dir = path ?? (await tempDir());
  if (!path) {
    sh(dir, "init", "-q", "-b", "main");
    await commit2(dir, "a.txt", "init");
  }
  return { path: dir, repo: { id: "r", path: dir, host: null, defaultBranch: "main" } as unknown as Repo };
}
async function commit2(dir: string, file: string, message: string) {
  sh(dir, "config", "user.email", "test@example.com");
  sh(dir, "config", "user.name", "Test");
  return commit(dir, file, message);
}

/** A repo with a `feature` branch two commits ahead of main, and main one commit ahead of where it forked. */
async function forked() {
  const r = await newRepo();
  sh(r.path, "checkout", "-q", "-b", "feature");
  const f1 = await commit(r.path, "f1.txt", "feature one");
  const f2 = await commit(r.path, "f2.txt", "feature two");
  sh(r.path, "checkout", "-q", "main");
  const m1 = await commit(r.path, "m.txt", "main work");
  return { ...r, f1, f2, m1 };
}

const subjects = (path: string, range: string) => sh(path, "log", "--format=%s", range).split("\n").filter(Boolean);

describe("RepoActions.refAction (the graph's right-click menu)", () => {
  it("merges a branch into the checked-out one, and undoes the merge", async () => {
    const { path, repo, m1 } = await forked();
    const actions = new RepoActions();
    const h = await actions.refAction(repo, { op: "merge", ref: "feature" }, identity);
    expect(h.undo).toBe("merge feature");
    expect(sh(path, "log", "-1", "--format=%P").split(" ")).toHaveLength(2);
    expect(sh(path, "log", "-1", "--format=%cn")).toBe("Tester");
    await actions.undo(repo);
    expect(sh(path, "rev-parse", "HEAD")).toBe(m1);
  });

  /** main and `other` both changed a.txt; `other` also added b.txt. */
  async function conflicting() {
    const r = await newRepo();
    sh(r.path, "checkout", "-q", "-b", "other");
    await commit(r.path, "a.txt", "theirs");
    await commit(r.path, "b.txt", "theirs too");
    sh(r.path, "checkout", "-q", "main");
    const head = await commit(r.path, "a.txt", "ours");
    return { ...r, head };
  }

  it("leaves a merge that conflicts in progress, then commits it once the files are resolved", async () => {
    const { path, repo, head } = await conflicting();
    const actions = new RepoActions();
    const git = new RepoGit();
    const stopped = await actions.refAction(repo, { op: "merge", ref: "other" }, identity);
    expect(stopped.conflicts).toBe(true);
    expect(sh(path, "rev-parse", "HEAD")).toBe(head);
    expect((await git.graph(repo, 10)).wip).toMatchObject({ conflicts: 1, merging: true });

    const wip = await git.workingChanges(repo);
    expect(wip.merge).toEqual({ ref: "other", summary: "Merge branch 'other'", description: "" });
    expect(wip.conflicted).toEqual([{ status: "M", path: "a.txt", oldPath: null }]);
    expect(wip.unstaged).toEqual([]);
    expect(wip.staged).toEqual([{ status: "A", path: "b.txt", oldPath: null }]);
    expect(wip.conflictedPatch).toContain("+<<<<<<< HEAD");
    expect(wip.unstagedPatch).not.toContain("diff --cc");

    // Still conflicted: no commit, no amend, no second merge.
    await expect(actions.commit(repo, { summary: "Merge branch 'other'" }, identity)).rejects.toThrow(/still have conflicts/);
    await expect(actions.commit(repo, { summary: "x", amend: true }, identity)).rejects.toThrow(/merge is in progress/);
    await expect(actions.refAction(repo, { op: "merge", ref: "other" }, identity)).rejects.toThrow(/in progress/);

    // Resolve it (staging marks it resolved), then Commit and Merge.
    await writeFile(join(path, "a.txt"), "both\n");
    await actions.stage(repo, ["a.txt"]);
    const resolved = await git.workingChanges(repo);
    expect(resolved.conflicted).toEqual([]);
    expect(resolved.merge?.ref).toBe("other");
    await actions.commit(repo, { summary: "Merge branch 'other'" }, identity);
    expect(sh(path, "log", "-1", "--format=%P").split(" ")).toHaveLength(2);
    expect(sh(path, "log", "-1", "--format=%s|%cn")).toBe("Merge branch 'other'|Tester");
    expect(sh(path, "status", "--porcelain")).toBe("");
    expect((await git.workingChanges(repo)).merge).toBeNull();
  });

  it("aborts a merge in progress, leaving the repo as it was", async () => {
    const { path, repo, head } = await conflicting();
    const actions = new RepoActions();
    await actions.refAction(repo, { op: "merge", ref: "other" }, identity);
    await actions.refAction(repo, { op: "merge-abort" }, identity);
    expect(sh(path, "rev-parse", "HEAD")).toBe(head);
    expect(sh(path, "status", "--porcelain")).toBe("");
    expect((await new RepoGit().graph(repo, 10)).wip).toBeNull();
    await expect(actions.refAction(repo, { op: "merge-abort" }, identity)).rejects.toThrow(/no merge in progress/);
  });

  it("rebases the checked-out branch onto another", async () => {
    const { path, repo, m1 } = await forked();
    sh(path, "checkout", "-q", "feature");
    const h = await new RepoActions().refAction(repo, { op: "rebase", ref: "main" }, identity);
    expect(h.undo).toBe("rebase onto main");
    expect(sh(path, "rev-parse", "HEAD~2")).toBe(m1);
    expect(subjects(path, "main..HEAD")).toEqual(["feature two", "feature one"]);
  });

  it("interactive rebase: reorders, rewords (any text), squashes and drops", async () => {
    const { path, repo, m1 } = await forked();
    sh(path, "checkout", "-q", "feature");
    const f3 = await commit(path, "f3.txt", "feature three");
    const plan = await new RepoGit().rebasePlan(repo, "main");
    expect(plan.commits.map((c) => c.subject)).toEqual(["feature one", "feature two", "feature three"]);
    const [f1, f2] = plan.commits.map((c) => c.hash) as [string, string, string];
    const message = `it's "quoted" $HOME \`x\` 100%\n\nbody line`;
    await new RepoActions().refAction(
      repo,
      {
        op: "interactive-rebase",
        ref: "main",
        steps: [
          { hash: f3, action: "reword", message },
          { hash: f1, action: "fixup" },
          { hash: f2, action: "drop" },
        ],
      },
      identity,
    );
    expect(sh(path, "rev-parse", "HEAD~1")).toBe(m1);
    expect(sh(path, "log", "-1", "--format=%B")).toBe(message);
    expect(sh(path, "show", "--name-only", "--format=", "HEAD").split("\n").sort()).toEqual(["f1.txt", "f3.txt"]);
  });

  it("merges and rebases onto the branch, never a tag with the same name", async () => {
    // Branch `release` and a tag `release` on another commit: git alone would pick the tag.
    const { path, repo, m1, f1 } = await forked();
    sh(path, "checkout", "-q", "-b", "release", "main");
    const r1 = await commit(path, "r.txt", "release work");
    // The tag sits on top of `feature one`, so a plan built on it would leave that commit out.
    sh(path, "checkout", "-q", "-b", "decoy", f1);
    await commit(path, "evil.txt", "not what you clicked");
    sh(path, "tag", "release");
    sh(path, "checkout", "-q", "feature");
    const featureHead = sh(path, "rev-parse", "HEAD");

    const actions = new RepoActions();
    await actions.refAction(repo, { op: "merge", ref: "release" }, identity);
    expect(sh(path, "rev-parse", "HEAD^2")).toBe(r1);
    expect(sh(path, "log", "-1", "--format=%s")).toBe("Merge branch 'release' into feature");
    expect(sh(path, "ls-files")).not.toContain("evil.txt");
    sh(path, "reset", "-q", "--hard", featureHead);

    // A remote-tracking branch keeps git's own wording too.
    sh(path, "update-ref", "refs/remotes/origin/release", r1);
    sh(path, "tag", "origin/release", "decoy");
    await actions.refAction(repo, { op: "merge", ref: "origin/release" }, identity);
    expect(sh(path, "rev-parse", "HEAD^2")).toBe(r1);
    expect(sh(path, "log", "-1", "--format=%s")).toBe("Merge remote-tracking branch 'origin/release' into feature");
    sh(path, "reset", "-q", "--hard", featureHead);

    const plan = await new RepoGit().rebasePlan(repo, "release");
    expect(plan.commits.map((c) => c.subject)).toEqual(["feature one", "feature two"]);
    await actions.refAction(repo, { op: "rebase", ref: "release" }, identity);
    expect(sh(path, "rev-parse", "HEAD~2")).toBe(r1);
    sh(path, "reset", "-q", "--hard", featureHead);

    await actions.refAction(
      repo,
      { op: "interactive-rebase", ref: "release", steps: plan.commits.map((c) => ({ hash: c.hash, action: "pick" as const })) },
      identity,
    );
    expect(sh(path, "rev-parse", "HEAD~2")).toBe(r1);
    expect(sh(path, "rev-parse", "HEAD~3")).toBe(m1);
  });

  it("interactive rebase refuses steps that don't match the branch", async () => {
    const { path, repo, f1 } = await forked();
    sh(path, "checkout", "-q", "feature");
    const head = sh(path, "rev-parse", "HEAD");
    await expect(
      new RepoActions().refAction(repo, { op: "interactive-rebase", ref: "main", steps: [{ hash: f1, action: "pick" }] }, identity),
    ).rejects.toThrow(/changed since/);
    expect(sh(path, "rev-parse", "HEAD")).toBe(head);
  });

  it("checks out, creates a branch at a commit, renames and deletes branches", async () => {
    const { path, repo, f1 } = await forked();
    const actions = new RepoActions();
    await actions.refAction(repo, { op: "checkout", ref: "feature" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("feature");
    await actions.refAction(repo, { op: "create-branch", name: "at-f1", commit: f1 }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("at-f1");
    expect(sh(path, "rev-parse", "HEAD")).toBe(f1);
    await expect(actions.refAction(repo, { op: "delete-branch", ref: "at-f1" }, identity)).rejects.toThrow(/checked out/);
    await actions.refAction(repo, { op: "rename-branch", branch: "feature", name: "feat/renamed" }, identity);
    expect(sh(path, "branch", "--list", "feat/renamed")).toContain("feat/renamed");
    await actions.refAction(repo, { op: "delete-branch", ref: "feat/renamed" }, identity);
    expect(sh(path, "branch", "--list", "feat/renamed")).toBe("");
    await expect(actions.refAction(repo, { op: "checkout", ref: "--orphan" }, identity)).rejects.toThrow();
  });

  it("deletes a local branch that isn't checked out while a task runs in the repo, and refuses everything else", async () => {
    const { path, repo, f1 } = await forked();
    sh(path, "branch", "old", f1);
    const actions = new RepoActions(() => true);
    await actions.refAction(repo, { op: "delete-branch", ref: "old" }, identity);
    expect(sh(path, "branch", "--list", "old")).toBe("");
    await expect(actions.refAction(repo, { op: "delete-branch", ref: "main" }, identity)).rejects.toThrow(/checked out/);
    await expect(actions.refAction(repo, { op: "rename-branch", branch: "feature", name: "x" }, identity)).rejects.toThrow(/task is running/);
    await expect(actions.refAction(repo, { op: "delete-branch", ref: "origin/feature", remote: true }, identity)).rejects.toThrow(/task is running/);
    expect(sh(path, "branch", "--list", "feature")).toContain("feature");
  });

  it("refuses a checkout that would overwrite uncommitted changes, naming the files", async () => {
    const { path, repo } = await forked();
    sh(path, "checkout", "-q", "feature");
    await commit(path, "a.txt", "feature edit");
    sh(path, "checkout", "-q", "main");
    await writeFile(join(path, "a.txt"), "mine\n");
    await expect(new RepoActions().refAction(repo, { op: "checkout", ref: "feature" }, identity)).rejects.toThrow(
      /Can't check out feature: your uncommitted changes[\s\S]*a\.txt/,
    );
    expect(sh(path, "branch", "--show-current")).toBe("main");
    expect(await readFile(join(path, "a.txt"), "utf8")).toBe("mine\n");
    // Changes that don't clash come along, as with git.
    sh(path, "checkout", "--", "a.txt");
    await writeFile(join(path, "new.txt"), "mine\n");
    await new RepoActions().refAction(repo, { op: "checkout", ref: "feature" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("feature");
    expect(await readFile(join(path, "new.txt"), "utf8")).toBe("mine\n");
  });

  it("refuses a checkout while a merge is in progress", async () => {
    const { path, repo } = await newRepo();
    sh(path, "checkout", "-q", "-b", "other");
    await commit(path, "a.txt", "theirs");
    sh(path, "checkout", "-q", "main");
    await commit(path, "a.txt", "ours");
    expect(() => sh(path, "merge", "other")).toThrow();
    await expect(new RepoActions().refAction(repo, { op: "checkout", ref: "other" }, identity)).rejects.toThrow(/in progress/);
    expect(sh(path, "branch", "--show-current")).toBe("main");
  });

  it("cherry-picks, reverts, resets and tags", async () => {
    const { path, repo, f1, m1 } = await forked();
    const actions = new RepoActions();
    await actions.refAction(repo, { op: "cherry-pick", commit: f1 }, identity);
    expect(subjects(path, "-1")).toEqual(["feature one"]);
    expect(await readFile(join(path, "f1.txt"), "utf8")).toBe("feature one\n");
    await actions.refAction(repo, { op: "revert", commit: sh(path, "rev-parse", "HEAD") }, identity);
    expect(subjects(path, "-1")[0]).toMatch(/^Revert "feature one"/);
    await actions.refAction(repo, { op: "reset", commit: m1, mode: "hard" }, identity);
    expect(sh(path, "rev-parse", "HEAD")).toBe(m1);
    await actions.refAction(repo, { op: "tag", name: "v1", commit: m1 }, identity);
    await actions.refAction(repo, { op: "tag", name: "v1-notes", commit: f1, message: "Release notes" }, identity);
    expect(sh(path, "rev-parse", "v1^{commit}")).toBe(m1);
    expect(sh(path, "cat-file", "-t", "v1-notes")).toBe("tag");
    expect(sh(path, "tag", "-l", "--format=%(contents:subject)", "v1-notes")).toBe("Release notes");
    await expect(actions.refAction(repo, { op: "tag", name: "v1", commit: m1 }, identity)).rejects.toThrow(/already exists/);
  });

  it("pushes, sets upstreams, pulls a branch that isn't checked out, and works with remote branches", async () => {
    const remote = await tempDir();
    sh(remote, "init", "-q", "--bare", "-b", "main");
    const { path, repo } = await newRepo();
    sh(path, "remote", "add", "origin", remote);
    const actions = new RepoActions();

    // No upstream yet: pushed to origin and tracked.
    await actions.refAction(repo, { op: "push", branch: "main" }, identity);
    expect(sh(path, "rev-parse", "--abbrev-ref", "main@{upstream}")).toBe("origin/main");

    // Set upstream to a branch that isn't on the remote yet: pushed there.
    sh(path, "branch", "topic");
    await actions.refAction(repo, { op: "set-upstream", branch: "topic", upstream: "origin/topic-remote" }, identity);
    expect(sh(remote, "rev-parse", "topic-remote")).toBe(sh(path, "rev-parse", "topic"));
    expect(sh(path, "rev-parse", "--abbrev-ref", "topic@{upstream}")).toBe("origin/topic-remote");

    // Someone else pushes to topic-remote; pull it into topic without checking it out.
    const other = await tempDir();
    execFileSync("git", ["clone", "-q", "-b", "topic-remote", remote, other]);
    const theirs = await commit2(other, "t.txt", "their topic work");
    sh(other, "push", "-q", "origin", "topic-remote");
    await actions.refAction(repo, { op: "pull", branch: "topic" }, identity);
    expect(sh(path, "rev-parse", "topic")).toBe(theirs);
    expect(sh(path, "branch", "--show-current")).toBe("main");

    // Check out a remote-only branch: a local tracking branch is made.
    sh(other, "push", "-q", "origin", "topic-remote:only-remote");
    sh(path, "fetch", "-q", "origin");
    await actions.refAction(repo, { op: "checkout", ref: "origin/only-remote" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("only-remote");
    expect(sh(path, "rev-parse", "--abbrev-ref", "only-remote@{upstream}")).toBe("origin/only-remote");

    // Delete a branch on the remote.
    await actions.refAction(repo, { op: "delete-branch", ref: "origin/only-remote", remote: true }, identity);
    expect(sh(remote, "branch", "--list", "only-remote")).toBe("");
  });

  it("checking out a remote branch its local branch is behind brings the local one up to it", async () => {
    const { path, repo, m1 } = await forked();
    // origin/main is one commit ahead of main; feature is checked out.
    sh(path, "remote", "add", "origin", path);
    const ahead = sh(path, "commit-tree", "-p", m1, "-m", "upstream work", `${m1}^{tree}`);
    sh(path, "update-ref", "refs/remotes/origin/main", ahead);
    sh(path, "checkout", "-q", "feature");
    const actions = new RepoActions();
    await actions.refAction(repo, { op: "checkout", ref: "origin/main" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("main");
    expect(sh(path, "rev-parse", "main")).toBe(ahead);

    // Already on it and up to date: nothing moves. Diverged (local has its own commit): only checked out.
    await actions.refAction(repo, { op: "checkout", ref: "origin/main" }, identity);
    expect(sh(path, "rev-parse", "main")).toBe(ahead);
    const own = await commit(path, "own.txt", "local only");
    sh(path, "update-ref", "refs/remotes/origin/main", m1);
    sh(path, "checkout", "-q", "feature");
    await actions.refAction(repo, { op: "checkout", ref: "origin/main" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("main");
    expect(sh(path, "rev-parse", "main")).toBe(own);

    // "Create Branch Here": a new branch tracking the remote one; main stays where it was.
    sh(path, "checkout", "-q", "feature");
    await actions.refAction(repo, { op: "checkout", ref: "origin/main", as: "main-2" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("main-2");
    expect(sh(path, "rev-parse", "main-2")).toBe(m1);
    expect(sh(path, "rev-parse", "--abbrev-ref", "main-2@{upstream}")).toBe("origin/main");
    expect(sh(path, "rev-parse", "main")).toBe(own);
    await expect(actions.refAction(repo, { op: "checkout", ref: "origin/main", as: "main" }, identity)).rejects.toThrow(/already exists/);

    // "Reset Local to Here": main moved to origin/main and checked out.
    await actions.refAction(repo, { op: "checkout", ref: "origin/main", reset: true }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("main");
    expect(sh(path, "rev-parse", "main")).toBe(m1);
  });

  it("a remote branch whose local branch is behind isn't checked out when local changes block the fast-forward (#87)", async () => {
    const { path, repo, m1 } = await forked();
    sh(path, "remote", "add", "origin", path);
    // origin/main changes a.txt; a.txt has an uncommitted edit; feature is checked out.
    sh(path, "checkout", "-q", "main");
    const ahead = await commit(path, "a.txt", "upstream a");
    sh(path, "update-ref", "refs/remotes/origin/main", ahead);
    sh(path, "branch", "--set-upstream-to=origin/main", "main");
    sh(path, "reset", "-q", "--hard", m1);
    sh(path, "checkout", "-q", "feature");
    await writeFile(join(path, "a.txt"), "mine\n");
    const actions = new RepoActions();
    await expect(actions.refAction(repo, { op: "checkout", ref: "origin/main" }, identity)).rejects.toThrow(/Can't check out origin\/main/);
    expect(sh(path, "branch", "--show-current")).toBe("feature");
    expect(sh(path, "rev-parse", "main")).toBe(m1);
    expect(await readFile(join(path, "a.txt"), "utf8")).toBe("mine\n");

    // Without the edit it moves up and is checked out, keeping its upstream.
    sh(path, "checkout", "--", "a.txt");
    await actions.refAction(repo, { op: "checkout", ref: "origin/main" }, identity);
    expect(sh(path, "branch", "--show-current")).toBe("main");
    expect(sh(path, "rev-parse", "main")).toBe(ahead);
    expect(sh(path, "rev-parse", "--abbrev-ref", "main@{upstream}")).toBe("origin/main");
  });

  it("merges with a merge commit even when a fast-forward would do", async () => {
    const { path, repo, f2 } = await newRepo().then(async (r) => {
      sh(r.path, "checkout", "-q", "-b", "staging");
      await commit(r.path, "s1.txt", "staging one");
      const f2 = await commit(r.path, "s2.txt", "staging two");
      sh(r.path, "checkout", "-q", "main");
      return { ...r, f2 };
    });
    const before = sh(path, "rev-parse", "HEAD");
    await new RepoActions().refAction(repo, { op: "merge", ref: "staging" }, identity);
    expect(sh(path, "log", "-1", "--format=%P").split(" ")).toEqual([before, f2]);
    expect(sh(path, "log", "-1", "--format=%s")).toBe("Merge branch 'staging'");
    expect(sh(path, "branch", "--show-current")).toBe("main");
  });

  it("compares a commit with the working directory", async () => {
    const { path, repo, m1 } = await forked();
    await writeFile(join(path, "a.txt"), "changed\n");
    const result = await new RepoGit().compare(repo, sh(path, "rev-parse", "HEAD~1"));
    expect(result.files.map((f) => `${f.status} ${f.path}`).sort()).toEqual(["A m.txt", "M a.txt"]);
    expect(result.patch).toContain("+changed");
    expect(m1).toBeTruthy();
  });

  it("lists stashes (not drawn in the graph), and applies, pops, renames and drops them", async () => {
    const { path, repo } = await newRepo();
    const git = new RepoGit();
    const actions = new RepoActions();
    await writeFile(join(path, "a.txt"), "first\n");
    sh(path, "stash", "push", "-q", "-m", "first change");
    await writeFile(join(path, "a.txt"), "second\n");
    sh(path, "stash", "push", "-q");

    const graph = await git.graph(repo, 50);
    expect(graph.commits.map((c) => c.subject)).toEqual(["init"]);
    expect(graph.stashes.map((st) => [st.index, st.message])).toEqual([
      [0, expect.stringMatching(/^WIP on main: [0-9a-f]+ init$/)],
      [1, "On main: first change"],
    ]);
    const [second, first] = graph.stashes as [StashEntry, StashEntry];
    expect(second.base).toBe(sh(path, "rev-parse", "HEAD"));
    // The stash's diff, as a commit against the commit it was made on.
    expect((await git.commit(repo, second.hash)).patch).toContain("+second");

    // A list that changed since it was read is refused.
    await expect(actions.refAction(repo, { op: "stash-drop", index: 0, stash: first.hash }, identity)).rejects.toThrow(/changed/);

    // Rename: kept (moved to the top), with the new message.
    await actions.refAction(repo, { op: "stash-rename", index: 1, stash: first.hash, message: "renamed it" }, identity);
    let list = await git.stashes(repo);
    expect(list.map((st) => [st.hash, st.message])).toEqual([
      [first.hash, "renamed it"],
      [second.hash, second.message],
    ]);

    // Apply keeps the stash.
    await actions.refAction(repo, { op: "stash-apply", index: 1, stash: second.hash }, identity);
    expect(await readFile(join(path, "a.txt"), "utf8")).toBe("second\n");
    expect(await git.stashes(repo)).toHaveLength(2);
    sh(path, "checkout", "--", "a.txt");

    // Pop drops it.
    await actions.refAction(repo, { op: "stash-apply", index: 0, stash: first.hash, pop: true }, identity);
    expect(await readFile(join(path, "a.txt"), "utf8")).toBe("first\n");
    list = await git.stashes(repo);
    expect(list.map((st) => st.hash)).toEqual([second.hash]);

    await actions.refAction(repo, { op: "stash-drop", index: 0, stash: second.hash }, identity);
    expect(await git.stashes(repo)).toEqual([]);
  });

  it("stashes every change (untracked files too) from the toolbar, and refuses when there are none", async () => {
    const { path, repo } = await newRepo();
    const git = new RepoGit();
    const actions = new RepoActions();
    await expect(actions.refAction(repo, { op: "stash-save" }, identity)).rejects.toThrow(/no changes/);

    await writeFile(join(path, "a.txt"), "changed\n");
    await writeFile(join(path, "new.txt"), "new\n");
    await actions.refAction(repo, { op: "stash-save", message: "  my work " }, identity);
    expect(sh(path, "status", "--porcelain")).toBe("");
    const [top] = await git.stashes(repo);
    expect(top?.message).toBe("On main: my work");

    // Pop (the toolbar's Pop is stash@{0}) brings both back.
    await actions.refAction(repo, { op: "stash-apply", index: 0, stash: top!.hash, pop: true }, identity);
    expect(await readFile(join(path, "a.txt"), "utf8")).toBe("changed\n");
    expect(await readFile(join(path, "new.txt"), "utf8")).toBe("new\n");
    expect(await git.stashes(repo)).toEqual([]);
  });

  it("refuses while a task is running in the repo", async () => {
    const { repo, m1 } = await forked();
    const actions = new RepoActions(() => true);
    await expect(actions.refAction(repo, { op: "reset", commit: m1, mode: "soft" }, identity)).rejects.toThrow(/task is running/);
  });
});
