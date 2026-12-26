import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { type RecordedRun, Repo } from "@my-ai-slaves/shared";
import { addRun, defaultRun, RunChanges } from "../src/services/run-changes";
import { tempDir } from "./helpers";

const OLD = { GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2020-01-01T00:00:00Z" };
const sh = (cwd: string, args: string[], env: Record<string, string> = {}) =>
  execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...env } });

async function setup(host: string | null = null) {
  const dir = await tempDir();
  const path = join(dir, "repo");
  await mkdir(path);
  sh(path, ["init", "-q", "-b", "main"]);
  sh(path, ["config", "user.email", "test@example.com"]);
  sh(path, ["config", "user.name", "Test"]);
  await writeFile(join(path, "a.txt"), "one\n");
  await writeFile(join(path, "dirty.txt"), "clean\n");
  sh(path, ["add", "."]);
  sh(path, ["commit", "-q", "-m", "init"], OLD);
  const repo = Repo.parse({ id: "repo", name: "repo", path, host, defaultBranch: "main" });
  const changes = new RunChanges(join(dir, "data"));
  const info = { taskId: "task_0001_x", prompt: 0, text: "x", at: "2026-01-01T00:00:00.000Z" };
  const record = async (work: () => Promise<unknown>) => {
    const start = await changes.start(repo, info);
    if (!start) throw new Error("not recorded");
    await work();
    const run = await changes.finish(repo, start);
    if (!run) throw new Error("not finished");
    expect(existsSync(start.dir)).toBe(false);
    expect(existsSync(start.gitDir)).toBe(false);
    return { ...run, files: [...run.patch.matchAll(/^diff --git "?a\/([^\s"]+)/gm)].map((m) => m[1]).sort() };
  };
  const write = (name: string, text: string) => writeFile(join(path, name), text);
  return { dir, path, repo, changes, info, record, write };
}

/** Every file of `.git` with its contents' hash. */
async function gitFolder(path: string): Promise<string[]> {
  const root = join(path, ".git");
  const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
  return Promise.all(files.sort().map(async (f) => `${f} ${createHash("sha1").update(await readFile(f)).digest("hex")}`));
}

describe("RunChanges", () => {
  it("leaves out what was already uncommitted, and writes nothing in the repo", async () => {
    const { path, record, write } = await setup();
    await write("dirty.txt", "mine\n");
    await write("mine.txt", "untracked\n");
    const before = await gitFolder(path);
    const run = await record(async () => {
      await write("a.txt", "one\ntwo\n");
      await write("dirty.txt", "mine\nand the run's\n");
      await write("new é.txt", "new\n");
    });
    expect(run.patch).not.toContain("mine.txt");
    expect(run.patch).not.toContain("+mine");
    expect(run.patch).toContain("+and the run's");
    expect(run.patch).toContain("+two");
    expect(run.patch).toContain("new é.txt");
    expect(run).toMatchObject({ ref: "main", startedOn: { ref: "main" } });
    expect(await gitFolder(path)).toEqual(before);
  });

  it("shows committed work like uncommitted work", async () => {
    const { path, record, write } = await setup();
    await write("mine.txt", "untracked\n");
    const run = await record(async () => {
      await write("a.txt", "two\n");
      sh(path, ["add", "-A"]);
      sh(path, ["commit", "-q", "-m", "work"]);
    });
    expect(run.files).toEqual(["a.txt"]);
  });

  it("leaves out older commits a run pulled or switched to, not its own work on top", async () => {
    const { path, record, write } = await setup();
    sh(path, ["checkout", "-q", "-b", "theirs"]);
    await write("theirs.txt", "theirs\n");
    await rm(join(path, "a.txt"));
    sh(path, ["add", "-A"]);
    sh(path, ["commit", "-q", "-m", "theirs"], OLD);
    sh(path, ["checkout", "-q", "main"]);
    await write("dirty.txt", "mine\n");
    const pulled = await record(async () => {
      sh(path, ["merge", "-q", "--ff-only", "theirs"]);
      await write("work.txt", "work\n");
      sh(path, ["add", "work.txt"]);
      sh(path, ["commit", "-q", "-m", "work"]);
    });
    expect(pulled.files).toEqual(["work.txt"]);

    const switched = await record(async () => {
      sh(path, ["checkout", "-q", "-b", "other", "theirs"]);
      await write("other.txt", "other\n");
    });
    expect(switched.files).toEqual(["other.txt"]);
    expect(switched.ref).toBe("other");
  });

  it("an amended commit doesn't bring the commit's earlier work in", async () => {
    const { path, record, write } = await setup();
    await write("earlier.txt", "earlier\n");
    sh(path, ["add", "-A"]);
    sh(path, ["commit", "-q", "-m", "earlier"], OLD);
    const run = await record(async () => {
      await write("a.txt", "two\n");
      sh(path, ["commit", "-q", "-a", "--amend", "-m", "amended"]);
    });
    expect(run.files).toEqual(["a.txt"]);
  });

  it("lists a new large file without its contents, and not one that was there before", async () => {
    const { record, write } = await setup();
    const big = "x".repeat(3 * 1024 * 1024);
    await write("old.log", big);
    const run = await record(() => write("new.log", big));
    expect(run.files).toEqual(["new.log"]);
    expect(run.patch).toContain("too-large");
  });

  it("records a run in a repo without commits", async () => {
    const { dir, changes, info } = await setup();
    const path = join(dir, "empty");
    await mkdir(path);
    sh(path, ["init", "-q", "-b", "main"]);
    const repo = Repo.parse({ id: "empty", name: "empty", path, defaultBranch: "main" });
    const start = await changes.start(repo, info);
    await writeFile(join(path, "first.txt"), "first\n");
    const run = await changes.finish(repo, start!);
    expect(run?.patch).toContain("first.txt");
    expect(run?.startedOn).toBeNull();
  });

  it("finds a run the app never finished", async () => {
    const { changes, repo, info } = await setup();
    const start = await changes.start(repo, info);
    expect(await changes.leftovers()).toEqual([start]);
    await changes.discard(null, start!);
    expect(await changes.leftovers()).toEqual([]);
  });

  describe.skipIf(process.platform === "win32")("on an SSH host", () => {
    afterEach(() => {
      delete process.env.SLAVES_SSH_BIN;
      delete process.env.FAKE_REMOTE_HOME;
    });
    it("records there, and cleans up after itself", async () => {
      const fake = fileURLToPath(new URL("./fixtures/fake-ssh.mjs", import.meta.url));
      await chmod(fake, 0o755);
      process.env.SLAVES_SSH_BIN = fake;
      process.env.FAKE_REMOTE_HOME = await tempDir();
      const { path, record, write } = await setup("testhost");
      await write("mine's.txt", "untracked\n");
      await write("old.log", "x".repeat(3 * 1024 * 1024));
      const before = await gitFolder(path);
      const run = await record(async () => {
        await write("a.txt", "two\n");
        await write("it's new.txt", "new\n");
        await write("new.log", "x".repeat(3 * 1024 * 1024));
      });
      expect(run.patch).toContain("it's new.txt");
      expect(run.patch).toContain("+two");
      expect(run.patch).toContain("new.log");
      expect(run.patch).not.toContain("mine's.txt");
      expect(run.patch).not.toContain("old.log");
      expect(await gitFolder(path)).toEqual(before);
      expect(await readdir(join(process.env.FAKE_REMOTE_HOME, ".my-ai-slaves", "runs"))).toEqual([]);
    });
  });
});

describe("recorded runs", () => {
  const run = (prompt: number, patch: string): RecordedRun => ({ at: "2026-01-01T00:00:00.000Z", prompt, text: "", ref: "main", startedOn: null, patch });
  it("keeps an empty run only while it is its prompt's only one, and opens on the latest with changes", () => {
    const limited = addRun([], run(0, ""));
    expect(limited).toHaveLength(1);
    const done = addRun(limited, run(0, "x"));
    expect(done).toEqual([run(0, "x")]);
    expect(addRun(done, run(0, ""))).toEqual(done);
    const question = addRun(done, run(1, ""));
    expect(question).toHaveLength(2);
    expect(defaultRun(question)).toBe(0);
    expect(defaultRun([run(0, "")])).toBe(0);
  });
});
