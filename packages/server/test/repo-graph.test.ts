import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repo } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { capPatch, parseMergeMessage, parseStatus, RepoGit, TOO_LARGE_REVISION, tooLargeEntry, UNTRACKED_FILE_MAX_BYTES, withoutUnmerged } from "../src/services/repo-git";
import { tempDir } from "./helpers";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

async function commit(repo: string, file: string, message: string) {
  await writeFile(join(repo, file), `${message}\n`);
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", message);
}

describe("RepoGit.graph", () => {
  it("lists every branch's commits with parents and refs, read-only", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    await commit(path, "a.txt", "init");
    sh(path, "checkout", "-q", "-b", "feature");
    await commit(path, "b.txt", "feature work: a | b, c");
    sh(path, "checkout", "-q", "main");
    await commit(path, "c.txt", "main work");
    sh(path, "merge", "-q", "--no-ff", "-m", "merge feature", "feature");
    sh(path, "tag", "v1");
    const before = sh(path, "for-each-ref").trim();

    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const graph = await new RepoGit().graph(repo, 10);

    expect(graph.head).toBe("main");
    expect(graph.more).toBe(false);
    expect(graph.commits.map((c) => c.subject)).toEqual(["merge feature", "main work", "feature work: a | b, c", "init"]);
    const [merge, , feature, init] = graph.commits;
    expect(merge!.parents).toHaveLength(2);
    expect(merge!.refs).toEqual(["HEAD -> main", "tag: v1"]);
    expect(feature!.refs).toEqual(["feature"]);
    expect(init!.parents).toEqual([]);
    expect(merge!.author).toBeTruthy();
    // Gravatar id: SHA-256 of the trimmed, lowercased email.
    expect(merge!.avatar).toBe(createHash("sha256").update(merge!.email.trim().toLowerCase()).digest("hex"));

    const limited = await new RepoGit().graph(repo, 2);
    expect(limited.commits).toHaveLength(2);
    expect(limited.more).toBe(true);
    // Nothing in the repo changed.
    expect(sh(path, "for-each-ref").trim()).toBe(before);
    expect(sh(path, "rev-parse", "--abbrev-ref", "HEAD").trim()).toBe("main");
  });

  it("keeps a commit whose subject holds separator bytes to one row with its own fields (#61)", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "T");
    await commit(path, "a.txt", "honest first commit");
    const fake = "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
    const crafted = `innocent subject\x1f\x1e\n${fake}\x1f\x1fLinus Torvalds\x1flinus@example.com\x1f2020-01-01T00:00:00Z\x1fSigned release\x1fHEAD -> main, tag: v9.9.9\x1e`;
    await writeFile(join(path, "b.txt"), "b\n");
    sh(path, "add", ".");
    sh(path, "commit", "-q", "--cleanup=verbatim", "-m", crafted);
    const tip = sh(path, "rev-parse", "HEAD").trim();
    const [name, email] = sh(path, "log", "-1", "--format=%an%n%ae").trim().split("\n");
    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const git = new RepoGit();

    const graph = await git.graph(repo, 10);
    expect(graph.commits).toHaveLength(2);
    const [top, first] = graph.commits;
    expect(top!.hash).toBe(tip);
    expect(top!.author).toBe(name);
    expect(top!.email).toBe(email);
    expect(top!.refs).toEqual(["HEAD -> main"]);
    expect(top!.subject.startsWith("innocent subject")).toBe(true);
    expect(first!.subject).toBe("honest first commit");
    expect(graph.commits.some((c) => c.hash === fake)).toBe(false);

    const detail = await git.commit(repo, tip);
    expect(detail.hash).toBe(tip);
    expect(detail.author).toBe(name);
    expect(detail.email).toBe(email);
    expect(detail.refs).toEqual(["HEAD -> main"]);
    expect(detail.committer).toBe(sh(path, "log", "-1", "--format=%cn").trim());

    // A stash message carrying the same bytes stays one entry.
    await writeFile(join(path, "b.txt"), "changed\n");
    sh(path, "stash", "push", "-q", "-m", `wip\x1e\x1fstash@{7}\x1f${fake}`);
    const stashes = await git.stashes(repo);
    expect(stashes).toHaveLength(1);
    expect(stashes[0]!.index).toBe(0);
    expect(stashes[0]!.author).toBe(name);
    expect(stashes[0]!.message).toContain("wip");
  });

  it("shows a stash's tracked changes and the untracked files it saved", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    sh(path, "config", "core.autocrlf", "false");
    await commit(path, "a.txt", "init");
    await writeFile(join(path, "a.txt"), "changed\n");
    await writeFile(join(path, "new.txt"), "brand new\n");
    sh(path, "stash", "push", "-q", "-u", "-m", "work in progress");
    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const git = new RepoGit();
    const [stash] = await git.stashes(repo);
    const detail = await git.commit(repo, stash!.hash);
    expect(detail.files).toEqual([
      { status: "M", oldPath: null, path: "a.txt" },
      { status: "A", oldPath: null, path: "new.txt" },
    ]);
    expect(detail.patch).toContain("+changed");
    expect(detail.patch).toContain("diff --git a/new.txt b/new.txt");
    expect(detail.patch).toContain("+brand new");
    expect(detail.truncated).toBeUndefined();

    // A plain commit gets nothing extra.
    const tip = sh(path, "rev-parse", "HEAD").trim();
    expect((await git.commit(repo, tip)).files).toEqual([{ status: "A", oldPath: null, path: "a.txt" }]);
  });

  it("returns an empty graph for a repo without commits", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    const graph = await new RepoGit().graph({ path, host: null } as unknown as Repo, 10);
    expect(graph.commits).toEqual([]);
  });
});

describe("RepoGit branches and commit details", () => {
  it("lists local and remote branches with ahead counts, and shows one commit's files and diff", async () => {
    const origin = await tempDir();
    sh(origin, "init", "-q", "-b", "main");
    sh(origin, "config", "user.email", "test@example.com");
    sh(origin, "config", "user.name", "Test");
    await commit(origin, "a.txt", "init");
    const path = await tempDir();
    sh(path, "clone", "-q", origin, ".");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    await commit(path, "b.txt", "local work");
    sh(path, "checkout", "-q", "-b", "fix/thing");
    await writeFile(join(path, "a.txt"), "changed\n");
    sh(path, "mv", "b.txt", "renamed.txt");
    sh(path, "commit", "-q", "-am", "fix: change a\n\nlonger body");
    sh(path, "checkout", "-q", "main");

    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const graph = await new RepoGit().graph(repo, 10);
    expect(graph.local.map((b) => b.name)).toEqual(["fix/thing", "main"]);
    const main = graph.local.find((b) => b.name === "main")!;
    expect(main).toMatchObject({ current: true, upstream: "origin/main", ahead: 1, behind: 0 });
    expect(graph.remote.map((b) => [b.remote, b.name, b.ref])).toEqual([["origin", "main", "origin/main"]]);

    const fix = await new RepoGit().commit(repo, graph.local[0]!.commit);
    expect(fix.subject).toBe("fix: change a");
    expect(fix.body).toBe("longer body");
    expect(fix.files).toEqual([
      { status: "M", path: "a.txt", oldPath: null },
      { status: "R", path: "renamed.txt", oldPath: "b.txt" },
    ]);
    expect(fix.patch).toContain("+changed");

    const root = await new RepoGit().commit(repo, graph.commits.at(-1)!.hash.slice(0, 8));
    expect(root.subject).toBe("init");
    expect(root.files).toEqual([{ status: "A", path: "a.txt", oldPath: null }]);
    expect(root.patch.startsWith("diff --git")).toBe(true);

    await expect(new RepoGit().commit(repo, "--output=x")).rejects.toThrow(/Not a commit hash/);
  });
});

describe("RepoGit working changes (the graph's WIP row)", () => {
  it("lists staged, unstaged and untracked files with their diffs, read-only", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    await commit(path, "a.txt", "init");
    await commit(path, "b.txt", "second");
    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const git = new RepoGit();

    expect((await git.graph(repo, 10)).wip).toBeNull();

    await writeFile(join(path, "a.txt"), "changed\n");
    sh(path, "add", "a.txt");
    await writeFile(join(path, "a.txt"), "changed again\n");
    sh(path, "rm", "-q", "b.txt");
    await mkdir(join(path, "dir"));
    await writeFile(join(path, "dir", "new.txt"), "brand new\n");
    const status = sh(path, "status", "--porcelain");

    const graph = await git.graph(repo, 10);
    expect(graph.wip).toEqual({ files: 3, added: 1, modified: 1, deleted: 1, conflicts: 0, merging: false });

    const wip = await git.workingChanges(repo);
    expect(wip.head).toBe("main");
    expect(wip.staged).toEqual([
      { status: "M", path: "a.txt", oldPath: null },
      { status: "D", path: "b.txt", oldPath: null },
    ]);
    expect(wip.unstaged).toEqual([
      { status: "M", path: "a.txt", oldPath: null },
      { status: "A", path: "dir/new.txt", oldPath: null },
    ]);
    expect(wip.stagedPatch).toContain("+changed\n");
    expect(wip.stagedPatch).toContain("deleted file mode");
    expect(wip.unstagedPatch).toContain("+changed again\n");
    expect(wip.unstagedPatch).toContain("+brand new\n");
    // Nothing in the repo changed.
    expect(sh(path, "status", "--porcelain")).toBe(status);
  });

  it("parses renames and conflicts from git status", () => {
    expect(parseStatus("R  new.txt\0old.txt\0UU both.txt\0?? x\0")).toEqual({
      staged: [{ status: "R", path: "new.txt", oldPath: "old.txt" }],
      unstaged: [{ status: "A", path: "x", oldPath: null }],
      conflicted: [{ status: "M", path: "both.txt", oldPath: null }],
    });
  });

  it("parses a working-tree rename (git add -N) as one file", () => {
    expect(parseStatus(" R new.txt\0old.txt\0 M other.txt\0")).toEqual({
      staged: [],
      unstaged: [
        { status: "R", path: "new.txt", oldPath: "old.txt" },
        { status: "M", path: "other.txt", oldPath: null },
      ],
      conflicted: [],
    });
  });

  it("names files with spaces and non-ASCII characters the same in the file list and the patch", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    const names = ["my file.txt", "café.txt", join("docs", "日本語", "読む.md")];
    await mkdir(join(path, "docs", "日本語"), { recursive: true });
    for (const name of names) await writeFile(join(path, name), "one\n");
    sh(path, "add", ".");
    sh(path, "commit", "-q", "-m", "init");
    for (const name of names) await writeFile(join(path, name), "two\n");
    sh(path, "commit", "-q", "-am", "change");
    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const git = new RepoGit();
    const posix = ["my file.txt", "café.txt", "docs/日本語/読む.md"];

    const detail = await git.commit(repo, sh(path, "rev-parse", "HEAD").trim());
    expect(detail.files.map((f) => f.path).sort()).toEqual([...posix].sort());
    for (const name of posix) expect(detail.patch).toContain(`+++ b/${name}`);

    for (const name of names) await writeFile(join(path, name), "three\n");
    const wip = await git.workingChanges(repo);
    expect(wip.unstaged.map((f) => f.path).sort()).toEqual([...posix].sort());
    for (const name of posix) expect(wip.unstagedPatch).toContain(`+++ b/${name}`);
    const compare = await git.compare(repo, sh(path, "rev-parse", "HEAD~1").trim());
    for (const name of posix) expect(compare.patch).toContain(`+++ b/${name}`);
  });

  it("reads git's merge message, without its comment lines", () => {
    expect(parseMergeMessage("Merge branch 'feat' into dev\n\n# Conflicts:\n#\tf\n")).toEqual({
      summary: "Merge branch 'feat' into dev",
      description: "",
    });
  });

  it("drops three-way diffs from an unstaged patch", () => {
    const plain = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n";
    expect(withoutUnmerged(plain)).toBe(plain);
    expect(withoutUnmerged(`diff --cc f\nindex 1,2..0\n--- a/f\n+++ b/f\n@@@ -1,1 -1,1 +1,5 @@@\n++x\n${plain}* Unmerged path g\n`)).toBe(plain);
  });
});

describe("RepoGit patch size limits", () => {
  async function repoWithChange() {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    await commit(path, "a.txt", "init");
    await writeFile(join(path, "a.txt"), "one line changed\n");
    return { path, repo: { path, host: null, defaultBranch: "main" } as unknown as Repo };
  }

  it("lists an untracked file over the limit as too large and still shows the other files", async () => {
    const { path, repo } = await repoWithChange();
    // Over the default limit: a dump that isn't gitignored.
    await writeFile(join(path, "dump.sql"), "INSERT INTO t VALUES (1);\n".repeat(Math.ceil((UNTRACKED_FILE_MAX_BYTES + 1024) / 26)));
    await writeFile(join(path, "small.txt"), "small\n");
    const git = new RepoGit();
    const start = { ref: "main", commit: sh(path, "rev-parse", "HEAD").trim() };

    for (const patch of [(await git.changesSince(repo, start)).patch, (await git.workingChanges(repo)).unstagedPatch]) {
      expect(patch).toContain("+one line changed\n");
      expect(patch).toContain("+small\n");
      expect(patch).toContain(`diff --git "a/dump.sql" "b/dump.sql"\nnew file mode 100644\nindex 0000000..${TOO_LARGE_REVISION}\n--- /dev/null\n+++ "b/dump.sql"\n`);
      expect(patch).not.toContain("INSERT INTO");
    }
    expect((await git.changesSince(repo, start)).truncated).toBeUndefined();
  });

  it("caps every patch, keeping whole files and marking the one it stops in", async () => {
    const { path, repo } = await repoWithChange();
    for (const n of [1, 2, 3]) await writeFile(join(path, `f${n}.txt`), `${"x".repeat(60)}\n`.repeat(100));
    sh(path, "add", ".");
    const git = new RepoGit({ patchMaxBytes: 10_000 });

    const wip = await git.workingChanges(repo);
    expect(wip.truncated).toBe(true);
    expect(Buffer.byteLength(wip.stagedPatch)).toBeLessThanOrEqual(10_000);
    expect(wip.stagedPatch).toContain("+one line changed\n");
    expect(wip.stagedPatch).toContain(`index 0000000..${TOO_LARGE_REVISION}`);
    const detail = await git.commit(repo, sh(path, "rev-parse", "HEAD").trim());
    expect(detail.truncated).toBeUndefined();
  });

  it("cuts a patch at a file boundary (pure)", () => {
    const a = "diff --git a/a b/a\nindex 1..2 100644\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-a\n+b\n";
    const b = `diff --git a/b b/b\nnew file mode 100644\nindex 0..3\n--- /dev/null\n+++ b/b\n@@ -0,0 +1 @@\n+${"y".repeat(100)}\n`;
    expect(capPatch(a + b, 1000, false)).toEqual({ patch: a + b, truncated: false });
    expect(capPatch(a + b, a.length + 20, false)).toEqual({
      patch: `${a}diff --git a/b b/b\nindex 0000000..${TOO_LARGE_REVISION}\nnew file mode 100644\n`,
      truncated: true,
    });
    expect(tooLargeEntry('we"ird.txt')).toContain('diff --git "a/we\\"ird.txt" "b/we\\"ird.txt"');
  });
});

describe("RepoGit read-only calls (#62)", () => {
  it("never refresh the index: status, changesSince, workingChanges and graph leave .git/index untouched", async () => {
    const path = await tempDir();
    sh(path, "init", "-q", "-b", "main");
    sh(path, "config", "user.email", "test@example.com");
    sh(path, "config", "user.name", "Test");
    await commit(path, "a.txt", "init");
    await commit(path, "b.txt", "second");
    const repo = { path, host: null, defaultBranch: "main" } as unknown as Repo;
    const start = { ref: "main", commit: sh(path, "rev-parse", "HEAD~1").trim() };
    const index = join(path, ".git", "index");
    const git = new RepoGit();
    const calls: [string, () => Promise<unknown>][] = [
      ["status", () => git.status(repo)],
      ["changesSince", () => git.changesSince(repo, start)],
      ["workingChanges", () => git.workingChanges(repo)],
      ["graph", () => git.graph(repo, 10)],
    ];
    for (const [name, call] of calls) {
      // Only the tracked file's mtime changes: a plain `git status` would refresh (rewrite) the index now.
      const later = new Date(Date.now() + 60_000 + Math.random() * 60_000);
      await utimes(join(path, "a.txt"), later, later);
      const before = await readFile(index);
      const beforeStat = await stat(index);
      await call();
      const afterStat = await stat(index);
      expect({ name, ino: afterStat.ino, mtime: afterStat.mtimeMs }).toEqual({ name, ino: beforeStat.ino, mtime: beforeStat.mtimeMs });
      expect((await readFile(index)).equals(before), name).toBe(true);
      await expect(stat(`${index}.lock`)).rejects.toThrow();
    }
  });
});
