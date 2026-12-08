import { describe, expect, it } from "vitest";
import { toggleOpen, withId, withoutId } from "../src/pages/scripts/scripts.utils";

describe("scripts utils", () => {
  it("toggleOpen opens a row or closes the open one", () => {
    expect(toggleOpen(null, "a")).toBe("a");
    expect(toggleOpen("b", "a")).toBe("a");
    expect(toggleOpen("a", "a")).toBeNull();
  });

  it("withId / withoutId return new sets", () => {
    const set = new Set(["a"]);
    const added = withId(set, "b");
    expect([...added]).toEqual(["a", "b"]);
    expect(set.size).toBe(1);
    const removed = withoutId(added, "a");
    expect([...removed]).toEqual(["b"]);
    expect(added.size).toBe(2);
  });
});
