import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cloudDriveOf, measureDataFolder } from "../src/storage/data-usage";
import { tempDir } from "./helpers";

describe("measureDataFolder", () => {
  it("totals bytes and files, lists top-level items biggest first", async () => {
    const root = await tempDir();
    await writeFile(join(root, "settings.json"), "x".repeat(10));
    await mkdir(join(root, "cli-config", "acct", "projects"), { recursive: true });
    await writeFile(join(root, "cli-config", "acct", "a.json"), "x".repeat(300));
    await writeFile(join(root, "cli-config", "acct", "projects", "s.jsonl"), "x".repeat(700));
    await mkdir(join(root, "attachments", "t1"), { recursive: true });
    await writeFile(join(root, "attachments", "t1", "image.png"), "x".repeat(50));
    await mkdir(join(root, "activity"));

    const usage = await measureDataFolder(root);
    expect(usage.bytes).toBe(1060);
    expect(usage.files).toBe(4);
    expect(usage.items).toEqual([
      { name: "cli-config", dir: true, bytes: 1000, files: 2 },
      { name: "attachments", dir: true, bytes: 50, files: 1 },
      { name: "settings.json", dir: false, bytes: 10, files: 1 },
      { name: "activity", dir: true, bytes: 0, files: 0 },
    ]);
    expect(usage.cloudDrive).toBeNull();
  });

  it("doesn't follow links", async () => {
    const root = await tempDir();
    const outside = await tempDir();
    await writeFile(join(outside, "big.bin"), "x".repeat(5000));
    await writeFile(join(root, "queue.json"), "[]");
    // A junction needs no admin rights on Windows; it is a plain directory link elsewhere.
    await symlink(outside, join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
    await mkdir(join(root, "attachments"));
    await symlink(outside, join(root, "attachments", "nested"), process.platform === "win32" ? "junction" : "dir");

    const usage = await measureDataFolder(root);
    expect(usage.bytes).toBe(2);
    expect(usage.files).toBe(1);
    expect(usage.items.map((i) => i.name)).toEqual(["queue.json", "attachments"]);
  });

  it("answers an empty result for a missing folder", async () => {
    const usage = await measureDataFolder(join(await tempDir(), "gone"));
    expect(usage).toMatchObject({ bytes: 0, files: 0, items: [] });
  });
});

describe("cloudDriveOf", () => {
  it.each([
    ["/Users/me/Library/CloudStorage/GoogleDrive-me@example.com/My Drive/slaves/.data", "Google Drive"],
    ["G:\\My Drive\\slaves\\.data", "Google Drive"],
    ["C:\\Users\\me\\Google Drive\\slaves", "Google Drive"],
    ["/Users/me/Library/Mobile Documents/com~apple~CloudDocs/slaves", "iCloud Drive"],
    ["C:\\Users\\me\\iCloudDrive\\slaves", "iCloud Drive"],
    ["/Users/me/Library/CloudStorage/OneDrive-Personal/slaves", "OneDrive"],
    ["C:\\Users\\me\\OneDrive - Contoso\\slaves", "OneDrive"],
    ["C:\\Users\\me\\OneDrive\\slaves", "OneDrive"],
    ["/Users/me/Library/CloudStorage/Dropbox/slaves", "Dropbox"],
    ["/Users/me/Dropbox/slaves", "Dropbox"],
    ["C:\\Users\\me\\Box\\slaves", "Box"],
    ["/Users/me/Library/CloudStorage/Box-Box/slaves", "Box"],
    ["/Users/me/projects/my-ai-slaves/.data", null],
    ["C:\\Users\\me\\Documents\\My AI Slaves", null],
    ["/Users/me/code/box/slaves", null],
  ])("%s → %s", (path, drive) => {
    expect(cloudDriveOf(path)).toBe(drive);
  });
});
