import { type FileData, parseDiff } from "react-diff-view";
import { describe, expect, it } from "vitest";
import {
  diffRangeText,
  fileKey,
  filePath,
  fileStats,
  fileTitle,
  lineCount,
  parsePatch,
  runLabels,
  splitPath,
  statsOf,
  toggleClosed,
} from "../src/components/diff-panel/diff-panel.utils";

const patch = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 1111111..2222222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,2 +1,2 @@",
  " keep",
  "-old",
  "+new",
  "+more",
  "diff --git a/gone.txt b/gone.txt",
  "deleted file mode 100644",
  "index 3333333..0000000",
  "--- a/gone.txt",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-bye",
  "",
].join("\n");

describe("diff panel utils", () => {
  const [changed, deleted] = parseDiff(patch) as [FileData, FileData];

  it("labels the runs by prompt, numbering a prompt that ran more than once", () => {
    const run = (prompt: number, text: string, empty = false) => ({ at: "2026-01-01T00:00:00.000Z", prompt, text, empty });
    expect(runLabels([run(0, "Add x"), run(0, "Add x"), run(1, "Now y"), run(2, "Why?", true)])).toEqual([
      "1. Add x (run 1)",
      "1. Add x (run 2)",
      "2. Now y",
      "3. Why? · no changes",
    ]);
  });

  it("says a recorded diff is this prompt's", () => {
    expect(diffRangeText({ ref: "main", from: "abc", startedOn: null, runs: [] })).toBe("main · changes from this prompt");
  });

  it("filePath uses the old path for a deleted file", () => {
    expect(filePath(changed)).toBe("src/a.ts");
    expect(filePath(deleted)).toBe("gone.txt");
  });

  it("fileStats counts added and deleted lines", () => {
    expect(fileStats(changed)).toEqual({ add: 2, del: 1 });
    expect(fileStats(deleted)).toEqual({ add: 0, del: 1 });
  });

  it("lineCount counts every diff line, context included", () => {
    expect(lineCount(changed)).toBe(4);
  });

  it("fileKey and fileTitle name a file", () => {
    expect(fileKey(changed)).toBe("src/a.ts->src/a.ts");
    expect(fileTitle(changed)).toBe("src/a.ts");
    expect(fileTitle({ ...changed, type: "rename", oldPath: "x.ts", newPath: "y.ts" })).toBe("x.ts → y.ts");
  });

  it("splitPath keeps the slash on the folder part", () => {
    expect(splitPath("src/lib/a.ts")).toEqual({ dir: "src/lib/", name: "a.ts" });
    expect(splitPath("a.ts")).toEqual({ dir: "", name: "a.ts" });
  });

  it("parsePatch: none for an empty patch, the files otherwise", () => {
    expect(parsePatch(undefined)).toEqual([]);
    expect(parsePatch("  \n")).toEqual([]);
    expect(parsePatch(patch)?.map(filePath)).toEqual(["src/a.ts", "gone.txt"]);
  });

  it("statsOf maps each file's key to its stats", () => {
    expect(statsOf(null).size).toBe(0);
    expect(statsOf([changed]).get(fileKey(changed))).toEqual({ add: 2, del: 1 });
  });

  it("diffRangeText says what the diff covers", () => {
    expect(diffRangeText({ ref: "main", from: "abcdef0123", startedOn: { ref: "main", commit: "abcdef0123" } })).toBe(
      "main · changes since abcdef0",
    );
    expect(diffRangeText({ ref: "feat", from: "abcdef0123", startedOn: { ref: "main", commit: "abcdef0123" } })).toBe(
      "feat · changes since abcdef0 (started on main)",
    );
    expect(diffRangeText({ ref: "ai/x", from: "abcdef0123", startedOn: null })).toBe("ai/x ← abcdef0");
  });

  it("toggleClosed adds or removes a folder without changing the old set", () => {
    const closed = new Set(["a"]);
    expect([...toggleClosed(closed, "b")]).toEqual(["a", "b"]);
    expect([...toggleClosed(closed, "a")]).toEqual([]);
    expect([...closed]).toEqual(["a"]);
  });
});
