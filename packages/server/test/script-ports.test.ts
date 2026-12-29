import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Repo, ScriptRunInfo } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  parseLsof,
  parseNetstat,
  parseProcessTable,
  parseSs,
  portsOf,
  processTree,
} from "../src/services/script-ports";
import { ScriptService } from "../src/services/script-service";
import { tempDir } from "./helpers";

describe("script ports", () => {
  it("walks a run's process tree (and its process group)", () => {
    const rows = parseProcessTable("  10   1  10\n  11  10  10\n  12  11  10\n  20   1  20\n  30   1  10\n");
    expect([...processTree(rows, 10)].sort()).toEqual([10, 11, 12]);
    expect([...processTree(rows, 10, 10)].sort()).toEqual([10, 11, 12, 30]);
    expect([...processTree(rows, [11, 20])].sort()).toEqual([11, 12, 20]);
    expect(parseProcessTable("4 1\r\n5 4\r\n")).toEqual([
      { pid: 4, ppid: 1 },
      { pid: 5, ppid: 4 },
    ]);
  });

  it("reads lsof, ss and netstat listeners", () => {
    expect(parseLsof("p12\nf20\nn*:5173\nf21\nn[::1]:5173\np99\nf3\nn127.0.0.1:3005\n")).toEqual([
      { pid: 12, port: 5173 },
      { pid: 12, port: 5173 },
      { pid: 99, port: 3005 },
    ]);
    expect(parseSs('LISTEN 0 511 *:5173 *:* users:(("node",pid=1234,fd=20))\nLISTEN 0 4096 [::]:22 [::]:*\n')).toEqual([
      { pid: 1234, port: 5173 },
    ]);
    const netstat = [
      "Active Connections",
      "  Proto  Local Address          Foreign Address        State           PID",
      "  TCP    0.0.0.0:3005           0.0.0.0:0              LISTENING       4321",
      "  TCP    127.0.0.1:52000        127.0.0.1:3005         ESTABLISHED     77",
      "  TCP    [::]:5173              [::]:0                 ABHÖREN         4322",
      "  UDP    0.0.0.0:5353           *:*                                    9",
    ].join("\r\n");
    expect(parseNetstat(netstat)).toEqual([
      { pid: 4321, port: 3005 },
      { pid: 4322, port: 5173 },
    ]);
    expect(portsOf([...parseLsof("p12\nn*:5173\nn*:24678\np99\nn*:3005\n")], new Set([12]))).toEqual([5173, 24678]);
  });

  it("lists running scripts with the port they listen on", async () => {
    const dir = await tempDir();
    const server = "require('http').createServer().listen(0,'127.0.0.1',function(){console.log('port '+this.address().port)})";
    await writeFile(join(dir, "package.json"), JSON.stringify({ name: "demo", scripts: { serve: `node -e "${server}"` } }));
    const chunks: string[] = [];
    const scripts = new ScriptService({
      scriptUpdated: (_r: string, _run: ScriptRunInfo) => {},
      scriptOutput: (_r, _id, chunk) => chunks.push(chunk),
    });
    const repo = { id: "demo", name: "Demo", path: dir, host: null } as unknown as Repo;
    try {
      await scripts.run(repo, "serve");
      const deadline = Date.now() + 20_000;
      while (!/port \d+/.test(chunks.join("")) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
      const port = Number(chunks.join("").match(/port (\d+)/)?.[1]);
      expect(port).toBeGreaterThan(0);

      expect(await scripts.running([{ id: "other", name: "Other" }], true)).toEqual([]);
      // A port lookup can time out on a busy machine (a cold PowerShell on Windows CI): ask again until it answers.
      let [listed] = await scripts.running([{ id: "demo", name: "Demo" }], true);
      const lookupDeadline = Date.now() + 45_000;
      while (!listed?.ports?.includes(port) && Date.now() < lookupDeadline) {
        await new Promise((r) => setTimeout(r, 250));
        [listed] = await scripts.running([{ id: "demo", name: "Demo" }], true);
      }
      expect(listed).toMatchObject({ repoId: "demo", repoName: "Demo", script: "serve", status: "running", host: null });
      expect(listed?.ports).toContain(port);
      const [quick] = await scripts.running([{ id: "demo", name: "Demo" }], false);
      expect(quick?.ports).toBeNull();
    } finally {
      await scripts.stopAll();
    }
    expect(await scripts.running([{ id: "demo", name: "Demo" }], true)).toEqual([]);
  }, 90_000);
});
