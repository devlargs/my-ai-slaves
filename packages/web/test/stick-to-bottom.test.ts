import { describe, expect, it } from "vitest";
import { BOTTOM_SLACK, stickAfterScroll } from "../src/lib/stick-to-bottom";

describe("stickAfterScroll", () => {
  it("follows again whenever the view is at the bottom", () => {
    expect(stickAfterScroll(0, true, false)).toBe(true);
    expect(stickAfterScroll(BOTTOM_SLACK - 1, false, false)).toBe(true);
  });

  it("lets go only when the user scrolls away from the bottom", () => {
    expect(stickAfterScroll(500, true, true)).toBe(false);
  });

  it("keeps following when the page itself moved the view (rows growing, late output)", () => {
    expect(stickAfterScroll(500, false, true)).toBe(true);
    expect(stickAfterScroll(500, false, false)).toBe(false);
  });
});
