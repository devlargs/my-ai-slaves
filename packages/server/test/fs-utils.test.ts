import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renameRetrying, writeFileAtomic } from "../src/storage/fs-utils";
import { tempDir } from "./helpers";

const busy = (code: string) => Object.assign(new Error(`${code}: busy`), { code });

describe("renameRetrying", () => {
  for (const code of ["EPERM", "EBUSY", "EACCES"]) {
    it(`retries a rename that fails with ${code} until it works`, async () => {
      let calls = 0;
      await renameRetrying("a", "b", 10, async () => {
        if (++calls < 4) throw busy(code);
      });
      expect(calls).toBe(4);
    });
  }

  it("gives up after the last try with the error", async () => {
    let calls = 0;
    const failing = renameRetrying("a", "b", 3, async () => {
      calls++;
      throw busy("EBUSY");
    });
    await expect(failing).rejects.toThrow("EBUSY");
    expect(calls).toBe(3);
  });

  it("doesn't retry other errors", async () => {
    let calls = 0;
    const failing = renameRetrying("a", "b", 10, async () => {
      calls++;
      throw busy("ENOENT");
    });
    await expect(failing).rejects.toThrow("ENOENT");
    expect(calls).toBe(1);
  });
});

describe("writeFileAtomic on Windows", () => {
  it.skipIf(process.platform !== "win32")("waits for another program holding the target open", async () => {
    const dir = await tempDir();
    const file = join(dir, "queue.json");
    await writeFile(file, "old\n");
    // Opened with no sharing (as a sync client or antivirus may), so a rename over it fails until it's closed.
    const script = `$f = [System.IO.File]::Open('${file.replace(/'/g, "''")}', 'Open', 'ReadWrite', 'None'); Write-Output held; Start-Sleep -Milliseconds 500; $f.Close()`;
    const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true });
    await new Promise<void>((resolve, reject) => {
      holder.stdout.on("data", (d: Buffer) => d.toString().includes("held") && resolve());
      holder.on("error", reject);
      holder.on("exit", () => resolve());
    });
    await writeFileAtomic(file, "new\n");
    expect(await readFile(file, "utf8")).toBe("new\n");
    await new Promise((r) => holder.on("exit", r).exitCode !== null && r(null));
  });
});
