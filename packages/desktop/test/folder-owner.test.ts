import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkFolderOwner, claimFolder, OWNER_FILE, ownerLabel } from "../src/folder-owner";

const mac = { installId: "install-mac", hostname: "macbook.local", platform: "darwin" };
const pc = { installId: "install-pc", hostname: "DESKTOP-1", platform: "win32" };

describe("data folder owner", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "slaves-owner-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("a folder nobody claimed is this computer's, and claiming it names this install", async () => {
    expect(await checkFolderOwner(dir, mac)).toEqual({ kind: "mine", claim: true });
    await claimFolder(dir, mac);
    const owner = JSON.parse(await readFile(join(dir, OWNER_FILE), "utf8"));
    expect(owner).toMatchObject({ installId: "install-mac", name: "macbook.local", platform: "darwin" });
    expect(await checkFolderOwner(dir, mac)).toEqual({ kind: "mine", claim: false });
  });

  it("the same folder opened on another computer (a synced drive) is another computer's", async () => {
    await claimFolder(dir, mac);
    expect(await checkFolderOwner(dir, pc)).toEqual({ kind: "other", label: "macbook (Mac)" });
    await claimFolder(dir, pc); // Use It on This Computer
    expect(await checkFolderOwner(dir, pc)).toEqual({ kind: "mine", claim: false });
    expect(await checkFolderOwner(dir, mac)).toEqual({ kind: "other", label: "DESKTOP-1 (PC)" });
  });

  it("a folder from before the check is another computer's when its cloud sync was set up on another kind", async () => {
    const id = "15a836d2-92ae-4174-b95b-af7106b2510c";
    await writeFile(
      join(dir, "cloud.json"),
      JSON.stringify({ machineId: id, machineName: "Mac", activeMachine: { machineId: id, name: "macbook (Mac)", platform: "darwin", since: null } }),
    );
    expect(await checkFolderOwner(dir, pc)).toEqual({ kind: "other", label: "macbook (Mac)" });
    expect(await checkFolderOwner(dir, mac)).toEqual({ kind: "mine", claim: true });
  });

  it("labels like the Cloud sync machine list", () => {
    expect(ownerLabel("Largs-MacBook-Pro.local", "darwin")).toBe("Largs-MacBook-Pro (Mac)");
    expect(ownerLabel("", "win32")).toBe("PC");
  });
});
