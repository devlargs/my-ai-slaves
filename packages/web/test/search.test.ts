import { matchesSearch } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";

describe("matchesSearch", () => {
  it("matches everything for an empty query", () => {
    expect(matchesSearch("", ["a"])).toBe(true);
    expect(matchesSearch("   ", [])).toBe(true);
  });
  it("needs every word, in any field, case-insensitively", () => {
    const fields = ["Fix the Login page", "my-repo", null, undefined, "personal"];
    expect(matchesSearch("login", fields)).toBe(true);
    expect(matchesSearch("LOGIN repo", fields)).toBe(true);
    expect(matchesSearch("login work", fields)).toBe(false);
  });
});
