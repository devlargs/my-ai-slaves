import { execFileSync } from "node:child_process";
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RepoService } from "../src/services/repo-service";
import { openDataStores } from "../src/storage/data-stores";
import { memoryLogger, tempDir } from "./helpers";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });

async function makeGitRepo(parent: string, name: string, branch = "main"): Promise<string> {
  const repo = join(parent, name);
  await mkdir(repo, { recursive: true });
  sh(repo, "init", "-q", "-b", branch);
  sh(repo, "config", "user.email", "t@example.com");
  sh(repo, "config", "user.name", "T");
  await writeFile(join(repo, "README.md"), "hi\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "init");
  return realpath(repo);
}

async function setup() {
  const dir = await tempDir();
  const { stores } = await openDataStores({ dataDir: join(dir, "data"), logger: memoryLogger() });
  return { dir, repos: new RepoService(stores) };
}

describe("RepoService.setPath: change a registered repo's folder (repo-management › Change a repo's folder from its card)", () => {
  it("a repo registered from the wrong folder takes the new folder, its name and a base branch found there", async () => {
    const { dir, repos } = await setup();
    const wrong = await makeGitRepo(dir, "app", "develop");
    const right = await makeGitRepo(dir, "site", "main");
    const repo = await repos.register(wrong);
    expect(repo.defaultBranch).toBe("develop");
    await repos.update(repo.id, { labels: ["Work"] });

    const moved = await repos.setPath(repo.id, right);
    expect(moved).toMatchObject({ id: repo.id, path: right, name: "site", defaultBranch: "main", labels: ["Work"] });
    expect(await repos.get(repo.id)).toMatchObject({ path: right, name: "site", defaultBranch: "main" });
    expect(repos.availabilityOf(repo.id)?.state).toBe("ok");
  });

  it("keeps a custom name and a base branch that exists in the new folder", async () => {
    const { dir, repos } = await setup();
    const first = await makeGitRepo(dir, "app");
    const second = await makeGitRepo(dir, "app-copy");
    sh(second, "branch", "release");
    sh(first, "branch", "release");
    const repo = await repos.register(first);
    await repos.update(repo.id, { name: "Client app", defaultBranch: "release" });

    const moved = await repos.setPath(repo.id, second);
    expect(moved).toMatchObject({ path: second, name: "Client app", defaultBranch: "release" });
  });

  it("refuses a folder another repo has, and leaves the repo as it was", async () => {
    const { dir, repos } = await setup();
    const a = await repos.register(await makeGitRepo(dir, "a"));
    const b = await repos.register(await makeGitRepo(dir, "b"));
    await expect(repos.setPath(a.id, b.path)).rejects.toThrow(`already registered as "b"`);
    expect((await repos.get(a.id)).path).toBe(a.path);
  });
});

describe("RepoService.checkAll (repo-management › Reachability check every minute)", () => {
  it("leaves repos hidden on this computer out and tells whether a shown one is unreachable", async () => {
    const { dir, repos } = await setup();
    const shown = await repos.register(await makeGitRepo(dir, "shown"));
    const hidden = await repos.register(await makeGitRepo(dir, "hidden"));
    await repos.setHidden(hidden.id, true);
    expect(await repos.checkAll()).toBe(false);

    await rm(hidden.path, { recursive: true, force: true });
    expect(await repos.checkAll()).toBe(false);
    expect(repos.availabilityOf(hidden.id)?.state).not.toBe("unreachable");

    await rm(shown.path, { recursive: true, force: true });
    expect(await repos.checkAll()).toBe(true);
    expect(repos.availabilityOf(shown.id)?.state).toBe("unreachable");
  });
});
