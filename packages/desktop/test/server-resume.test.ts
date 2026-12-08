import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startServer } from "../src/main/services/server-process";

// A stand-in for the bundled server: says it's ready, writes every message it gets to a file, stops on "shutdown".
const FAKE_SERVER = `
const fs = require("node:fs");
process.send({ type: "ready", port: Number(process.env.SLAVES_PORT) });
process.on("message", (m) => {
  fs.appendFileSync(process.env.FAKE_MESSAGES, JSON.stringify(m) + "\\n");
  if (m && m.type === "shutdown") process.exit(0);
});
`;

describe("server process", () => {
  it("tells the server when the computer wakes from sleep", async () => {
    const dir = await mkdtemp(join(tmpdir(), "slaves-resume-"));
    const entry = join(dir, "server.cjs");
    const messages = join(dir, "messages.ndjson");
    await writeFile(entry, FAKE_SERVER);
    await writeFile(messages, "");
    const server = await startServer({
      entry,
      webDir: dir,
      dataDir: dir,
      port: 39123,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", FAKE_MESSAGES: messages },
      logFile: join(dir, "server.log"),
    });
    expect(await server.started).toEqual({ ok: true, port: 39123 });
    server.resumed();
    await server.stop({ timeoutMs: 5000 });
    const got = (await readFile(messages, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(got).toEqual([{ type: "resume" }, { type: "shutdown", resumeRunning: false }]);
    server.resumed(); // after it stopped: nothing to send, no throw
  });
});
