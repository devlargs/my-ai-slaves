import { parseDiff } from "react-diff-view";
import { describe, expect, it } from "vitest";
import { filePath } from "../src/components/diff-panel";
import { normalizePatchPaths } from "../src/lib/patch-paths";

// What `git diff` prints with the default core.quotePath (and for names git always quotes).
const patch = [
  'diff --git "a/caf\\303\\251.txt" "b/caf\\303\\251.txt"',
  "index 7898192..6178079 100644",
  '--- "a/caf\\303\\251.txt"',
  '+++ "b/caf\\303\\251.txt"',
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "diff --git a/my file.txt b/my file.txt",
  "old mode 100644",
  "new mode 100755",
  "index 7898192..6178079",
  "--- a/my file.txt\t",
  "+++ b/my file.txt\t",
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "diff --git a/old name.txt b/new name.txt",
  "similarity index 100%",
  "rename from old name.txt",
  "rename to new name.txt",
  'diff --git "a/q\\"x.txt" "b/q\\"x.txt"',
  "index 7898192..6178079 100644",
  '--- "a/q\\"x.txt"',
  '+++ "b/q\\"x.txt"',
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "diff --git a/docs/日本語/読む.md b/docs/日本語/読む.md",
  "deleted file mode 100644",
  "index 7898192..0000000",
  "--- a/docs/日本語/読む.md",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-a",
  "diff --git a/two words.bin b/two words.bin",
  "index 7898192..6178079 100644",
  "Binary files a/two words.bin and b/two words.bin differ",
  "",
].join("\n");

describe("normalizePatchPaths", () => {
  it("gives parseDiff the exact file names", () => {
    const files = parseDiff(normalizePatchPaths(patch), { nearbySequences: "zip" });
    expect(files.map(filePath)).toEqual(["café.txt", "my file.txt", "new name.txt", 'q"x.txt', "docs/日本語/読む.md", "two words.bin"]);
    expect(files[2]!.oldPath).toBe("old name.txt");
    expect(files[1]!.hunks).toHaveLength(1);
  });

  it("leaves a plain patch and CRLF line ends alone", () => {
    const plain = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n";
    expect(normalizePatchPaths(plain)).toBe(plain.replace("diff --git a/x b/x", 'diff --git "a/x" "b/x"'));
    expect(normalizePatchPaths("--- a/my file\t\r\n")).toBe("--- a/my file\r\n");
    expect(normalizePatchPaths("@@ -1 +1 @@\n")).toBe("@@ -1 +1 @@\n");
  });
});
