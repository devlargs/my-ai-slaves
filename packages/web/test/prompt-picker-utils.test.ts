import { describe, expect, it } from "vitest";
import type { PromptSection } from "../src/components/prompt-picker/prompt-picker.types";
import {
  boundChips,
  defaultIds,
  firstLine,
  pruneTicked,
  tickedCount,
  toggleTicked,
} from "../src/components/prompt-picker/prompt-picker.utils";
import { librarySection, repoSection } from "../src/components/prompt-picker/prompt-sections";

const prompts = [
  { id: "a", name: "A", body: "first\nsecond", default: true },
  { id: "b", name: "B", body: "  " },
  { id: "c", name: "C", body: "c", default: true },
];

const section = (key: string, ids: string[]): PromptSection =>
  ({ key, title: key, source: { prompts, loadedFor: key, reload: () => {} }, bound: { ids, setIds: () => {} } }) as unknown as PromptSection;

describe("prompt picker utils", () => {
  it("firstLine previews the first line, or (empty)", () => {
    expect(firstLine("  first\nsecond")).toBe("first");
    expect(firstLine("   ")).toBe("(empty)");
  });

  it("defaultIds lists the default prompts in order", () => {
    expect(defaultIds(prompts)).toEqual(["a", "c"]);
  });

  it("toggleTicked ticks or unticks, keeping list order", () => {
    expect(toggleTicked(prompts, ["c"], "a")).toEqual(["a", "c"]);
    expect(toggleTicked(prompts, ["a", "c"], "a")).toEqual(["c"]);
  });

  it("pruneTicked drops prompts gone from the list, else returns the same array", () => {
    const ids = ["a", "c"];
    expect(pruneTicked(ids, prompts)).toBe(ids);
    expect(pruneTicked(["a", "z"], prompts)).toEqual(["a"]);
  });

  it("tickedCount and boundChips cover every section", () => {
    const sections = [section("one", ["a"]), section("two", ["c", "gone"])];
    expect(tickedCount(sections)).toBe(3);
    expect(boundChips(sections).map((c) => [c.section.key, c.id, c.prompt?.name])).toEqual([
      ["one", "a", "A"],
      ["two", "c", "C"],
      ["two", "gone", undefined],
    ]);
  });

  it("repoSection and librarySection describe their lists", () => {
    const source = { prompts: [], loadedFor: null, reload: () => {} };
    const bound = { ids: [], setIds: () => {} };
    expect(repoSection("web", source, bound)).toMatchObject({ key: "repo:web", title: "web prompts", manageHref: "#/repos" });
    expect(repoSection(undefined, source, bound)).toMatchObject({ key: "repo:", title: "Repo prompts" });
    expect(librarySection(source, bound)).toMatchObject({ key: "library", title: "Saved prompts", manageHref: "#/prompts" });
  });
});
