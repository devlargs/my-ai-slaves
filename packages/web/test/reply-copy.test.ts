import { describe, expect, it } from "vitest";
import { replyCopyText, selectionInside } from "../src/lib/reply-copy";

describe("replyCopyText", () => {
  const reply = "## Done\n\nFixed **the bug** in `a.ts`.";
  it("copies the whole reply as markdown with nothing selected", () => {
    expect(replyCopyText(reply, null)).toBe(reply);
  });
  it("copies the selection when there is one", () => {
    expect(replyCopyText(reply, "the bug")).toBe("the bug");
  });
  it("ignores a whitespace-only selection", () => {
    expect(replyCopyText(reply, " \n")).toBe(reply);
  });
});

describe("selectionInside", () => {
  const inside = {};
  const outside = {};
  const root = { contains: (n: unknown) => n === inside } as unknown as Node;
  const sel = (anchor: unknown, focus: unknown, collapsed = false) =>
    ({ isCollapsed: collapsed, rangeCount: 1, anchorNode: anchor, focusNode: focus, toString: () => "picked" }) as unknown as Selection;

  it("returns the text of a selection within the reply", () => {
    expect(selectionInside(root, sel(inside, inside))).toBe("picked");
  });
  it("ignores a selection that reaches outside the reply", () => {
    expect(selectionInside(root, sel(inside, outside))).toBeNull();
    expect(selectionInside(root, sel(outside, outside))).toBeNull();
  });
  it("ignores no selection or a collapsed one", () => {
    expect(selectionInside(root, null)).toBeNull();
    expect(selectionInside(root, sel(inside, inside, true))).toBeNull();
  });
});
