import { describe, expect, it } from "vitest";
import { sameSlash, slashReplacement, stepActive } from "@/pages/queue/message-input/message-input.utils";

describe("message input utils", () => {
  it("replaces the /word with the picked skill, adding a space unless one follows", () => {
    expect(slashReplacement("run /dep", 4, "dep", "deploy")).toEqual({ end: 8, text: "/deploy ", spaced: false });
    expect(slashReplacement("run /dep now", 4, "dep", "deploy")).toEqual({ end: 8, text: "/deploy", spaced: true });
  });

  it("moves the menu row with the arrows, wrapping around", () => {
    expect(stepActive(2, true, 3)).toBe(0);
    expect(stepActive(0, false, 3)).toBe(2);
  });

  it("knows when the /word under the caret is the one shown", () => {
    expect(sameSlash(null, { start: 0, query: "" })).toBe(false);
    expect(sameSlash({ start: 0, query: "a" }, { start: 0, query: "a" })).toBe(true);
    expect(sameSlash({ start: 0, query: "a" }, { start: 0, query: "ab" })).toBe(false);
  });
});
