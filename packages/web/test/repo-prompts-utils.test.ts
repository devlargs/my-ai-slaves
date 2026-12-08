import { describe, expect, it } from "vitest";
import { isSaveShortcut, reorderByIds, toggleId } from "../src/components/repo-prompts/repo-prompts.utils";

describe("repo prompts utils", () => {
  it("toggleId opens or closes an id without changing the old set", () => {
    const set = new Set(["a"]);
    expect([...toggleId(set, "b")]).toEqual(["a", "b"]);
    expect([...toggleId(set, "a")]).toEqual([]);
    expect([...set]).toEqual(["a"]);
  });

  it("reorderByIds follows the ids and skips unknown ones", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(reorderByIds(list, ["c", "x", "a", "b"])).toEqual([{ id: "c" }, { id: "a" }, { id: "b" }]);
  });

  it("isSaveShortcut is Cmd+S or Ctrl+S", () => {
    expect(isSaveShortcut({ key: "s", metaKey: true, ctrlKey: false })).toBe(true);
    expect(isSaveShortcut({ key: "s", metaKey: false, ctrlKey: true })).toBe(true);
    expect(isSaveShortcut({ key: "s", metaKey: false, ctrlKey: false })).toBe(false);
    expect(isSaveShortcut({ key: "a", metaKey: true, ctrlKey: false })).toBe(false);
  });
});
