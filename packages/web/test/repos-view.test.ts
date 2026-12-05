import { describe, expect, it } from "vitest";
import { parseReposView } from "../src/lib/repos-view";

describe("parseReposView", () => {
  it("defaults to the grid when nothing is saved", () => {
    expect(parseReposView(null)).toBe("grid");
    expect(parseReposView(undefined)).toBe("grid");
    expect(parseReposView("")).toBe("grid");
  });

  it("keeps a saved pick", () => {
    expect(parseReposView("list")).toBe("list");
    expect(parseReposView("grid")).toBe("grid");
  });

  it("treats anything else as the grid", () => {
    expect(parseReposView("LIST")).toBe("grid");
    expect(parseReposView("tiles")).toBe("grid");
  });
});
