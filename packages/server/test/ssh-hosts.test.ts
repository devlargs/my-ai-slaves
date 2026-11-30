/**
 * One server, two names: the Mac's ~/.ssh/config calls it `dev`, the PC's `tinsel.dev`. A repo added on
 * the Mac keeps `dev`; the PC maps it to its own alias (ssh-hosts.json, this computer only).
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Repo } from "@my-ai-slaves/shared";
import { afterEach, describe, expect, it } from "vitest";
import { localInvocation, setSshAliases } from "../src/remote/machine";
import { readSshHosts, setSshAlias } from "../src/services/ssh-hosts";
import { openDataStores } from "../src/storage/data-stores";
import { memoryLogger, tempDir } from "./helpers";

afterEach(() => setSshAliases({}));

const target = (args: string[]) => args[args.indexOf("-T") + 1];

describe("SSH host aliases", () => {
  it("runs ssh with this computer's name for a saved host", () => {
    const cmd = { command: "git", args: ["status"], cwd: "/srv/app" };
    expect(target(localInvocation("dev", cmd).args)).toBe("dev");
    setSshAliases({ dev: "tinsel.dev" });
    expect(target(localInvocation("dev", cmd).args)).toBe("tinsel.dev");
    expect(target(localInvocation("other", cmd).args)).toBe("other");
  });

  it("lists the saved hosts in use and keeps the mapping in this computer's file only", async () => {
    const dir = await tempDir();
    const dataDir = join(dir, "data");
    const sshConfig = join(dir, "ssh_config");
    await writeFile(sshConfig, "Host tinsel.dev\n  HostName dev-server.example.com\n  User me\n");
    const { stores } = await openDataStores({ dataDir, logger: memoryLogger() });
    const now = "2026-11-30T10:00:00+08:00";
    await stores.repos.update((file) => {
      file.repos.push(
        Repo.parse({
          id: "api",
          name: "api",
          host: "dev",
          path: "/home/me/api",
          defaultBranch: "main",
          accountChain: [],
          createdAt: now,
          updatedAt: now,
        }),
      );
    });
    const reposBefore = await readFile(join(dataDir, "repos.json"), "utf8");

    // Nothing written until a name is picked.
    await expect(readFile(stores.paths.sshHosts, "utf8")).rejects.toThrow();
    const before = await readSshHosts(stores, { sshConfig });
    expect(before.hosts).toEqual([{ host: "dev", alias: null, inConfig: false, usedBy: ["api"] }]);
    expect(before.local).toEqual([{ host: "tinsel.dev", hostname: "dev-server.example.com" }]);

    await setSshAlias(stores, "dev", "tinsel.dev");
    expect((await readSshHosts(stores, { sshConfig })).hosts[0]?.alias).toBe("tinsel.dev");
    expect(target(localInvocation("dev", { command: "git", args: [], cwd: null }).args)).toBe("tinsel.dev");
    // The repo itself is untouched: the Mac still finds it as `dev`.
    expect(await readFile(join(dataDir, "repos.json"), "utf8")).toBe(reposBefore);
    expect(JSON.parse(await readFile(stores.paths.sshHosts, "utf8")).aliases).toEqual({ dev: "tinsel.dev" });

    await setSshAlias(stores, "dev", null);
    expect((await readSshHosts(stores, { sshConfig })).hosts[0]?.alias).toBeNull();
    expect(target(localInvocation("dev", { command: "git", args: [], cwd: null }).args)).toBe("dev");

    await expect(setSshAlias(stores, "dev", "-oProxyCommand=x")).rejects.toThrow(/valid SSH host/);
  });
});
