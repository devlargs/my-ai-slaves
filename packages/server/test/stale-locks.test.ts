import { existsSync } from "node:fs";
import { mkdir, readdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clearStaleClaudeLocks } from "../src/providers/claude-code/stale-locks";
import { tempDir } from "./helpers";

const age = async (path: string, ms: number) => {
  const then = new Date(Date.now() - ms);
  await utimes(path, then, then);
};

describe("clearStaleClaudeLocks", () => {
  it("moves aside Claude's old lock folders, keeps fresh ones and never touches anything else", async () => {
    const root = await tempDir();
    const configDir = join(root, "cli-config", "work");
    await mkdir(join(configDir, ".oauth_refresh.lock"), { recursive: true });
    await mkdir(join(configDir, ".storage-write.lock"));
    await mkdir(`${configDir}.lock`);
    await mkdir(join(configDir, "other.lock"));
    await writeFile(join(configDir, ".credentials.json"), "{}");
    await age(join(configDir, ".oauth_refresh.lock"), 3600_000);
    await age(`${configDir}.lock`, 120_000);
    await age(join(configDir, "other.lock"), 3600_000);

    const cleared = await clearStaleClaudeLocks(configDir);
    expect(cleared.sort()).toEqual([".oauth_refresh.lock", "work.lock"]);
    expect(existsSync(join(configDir, ".oauth_refresh.lock"))).toBe(false);
    expect(existsSync(`${configDir}.lock`)).toBe(false);
    expect(existsSync(join(configDir, ".storage-write.lock"))).toBe(true);
    expect(existsSync(join(configDir, "other.lock"))).toBe(true);
    expect(existsSync(join(configDir, ".credentials.json"))).toBe(true);
    expect(await readdir(join(root, "cli-config"))).toEqual(["work"]);
  });

  it("does nothing when there is no lock or no folder", async () => {
    const root = await tempDir();
    expect(await clearStaleClaudeLocks(join(root, "missing"))).toEqual([]);
  });
});
