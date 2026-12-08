import type { ScriptRun } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { appendChunks, clean, updatedRun, withName } from "../src/components/repo-scripts/repo-scripts.utils";

const run = (fields: Partial<ScriptRun>): ScriptRun =>
  ({ id: "r1", repoId: "repo", script: "dev", commandLine: "npm run dev", status: "running", output: "", ...fields }) as ScriptRun;

describe("repo scripts utils", () => {
  it("clean strips colour codes and other terminal escapes", () => {
    expect(clean("\x1b[32mok\x1b[0m done")).toBe("ok done");
    expect(clean("\x1b]0;title\x07text")).toBe("text");
    expect(clean("plain")).toBe("plain");
  });

  it("withName adds or removes a name without changing the old set", () => {
    const set = new Set(["a"]);
    expect([...withName(set, "b", true)]).toEqual(["a", "b"]);
    expect([...withName(set, "a", false)]).toEqual([]);
    expect([...set]).toEqual(["a"]);
  });

  it("appendChunks adds output to the matching run and keeps the last `cap` characters", () => {
    const runs = { dev: run({ output: "abc" }), test: run({ id: "r2", script: "test", output: "x" }) };
    const next = appendChunks(runs, new Map([["r1", "def"]]), 4);
    expect(next.dev?.output).toBe("cdef");
    expect(next.test).toBe(runs.test);
  });

  it("updatedRun keeps the output only for the same run", () => {
    const runs = { dev: run({ output: "log" }) };
    const { output: _, ...info } = run({ status: "done" });
    expect(updatedRun(runs, info).dev).toMatchObject({ status: "done", output: "log" });
    expect(updatedRun(runs, { ...info, id: "r9" }).dev?.output).toBe("");
  });
});
