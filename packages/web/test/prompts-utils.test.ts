import type { SavedPromptView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { filesLabel, firstLine, isModShortcut, replacePrompt, sortByName, toggleInSet } from "../src/pages/prompts/prompts.utils";

const prompt = (id: string, name: string): SavedPromptView => ({ id, name, body: "", attachments: [] }) as unknown as SavedPromptView;

describe("prompts utils", () => {
  it("sorts by name, case-insensitive and numeric", () => {
    const sorted = sortByName([prompt("1", "b"), prompt("2", "Step 10"), prompt("3", "A"), prompt("4", "Step 2")]);
    expect(sorted.map((p) => p.name)).toEqual(["A", "b", "Step 2", "Step 10"]);
  });

  it("toggles an id in a copy of the set", () => {
    const set = new Set(["a"]);
    expect([...toggleInSet(set, "b")]).toEqual(["a", "b"]);
    expect([...toggleInSet(set, "a")]).toEqual([]);
    expect(set.size).toBe(1);
  });

  it("matches Cmd or Ctrl with the key", () => {
    expect(isModShortcut({ key: "s", metaKey: true, ctrlKey: false }, "s")).toBe(true);
    expect(isModShortcut({ key: "s", metaKey: false, ctrlKey: true }, "s")).toBe(true);
    expect(isModShortcut({ key: "s", metaKey: false, ctrlKey: false }, "s")).toBe(false);
    expect(isModShortcut({ key: "Enter", metaKey: true, ctrlKey: false }, "s")).toBe(false);
  });

  it("shows the first line, or (empty)", () => {
    expect(firstLine("  one\ntwo")).toBe("one");
    expect(firstLine("  ")).toBe("(empty)");
  });

  it("counts files", () => {
    expect(filesLabel(1)).toBe("1 file");
    expect(filesLabel(3)).toBe("3 files");
  });

  it("replaces the saved prompt in the list", () => {
    const saved = { ...prompt("2", "new") };
    expect(replacePrompt([prompt("1", "a"), prompt("2", "old")], saved)?.map((p) => p.name)).toEqual(["a", "new"]);
    expect(replacePrompt(undefined, saved)).toBeUndefined();
  });
});
