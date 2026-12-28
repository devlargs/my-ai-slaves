import { describe, expect, it } from "vitest";
import { pickedText, pickedTones, repoOptions, toggleValue } from "../src/components/filter-select/filter-select.utils";

const options = [
  { value: "a", label: "Alpha", count: 1 },
  { value: "b", label: "Beta", count: 2 },
  { value: "c", label: "Gamma", count: 0 },
];

describe("filter select", () => {
  it("ticks and unticks, in the options' order", () => {
    expect(toggleValue(options, ["c"], "a")).toEqual(["a", "c"]);
    expect(toggleValue(options, ["a", "c"], "c")).toEqual(["a"]);
    expect(toggleValue(options, ["a"], "a")).toEqual([]);
  });

  it("names one pick and counts several", () => {
    expect(pickedText(options, [])).toBeNull();
    expect(pickedText(options, ["b"])).toBe("Beta");
    expect(pickedText(options, ["a", "b"])).toBe("2");
  });

  it("gives the closed dropdown the colours of the ticked options that have one", () => {
    const toned = [options[0]!, { ...options[1]!, tone: { text: "green" } }, { ...options[2]!, tone: { text: "red" } }];
    expect(pickedTones(toned, ["c", "a", "b"])).toEqual([
      { value: "b", tone: { text: "green" } },
      { value: "c", tone: { text: "red" } },
    ]);
    expect(pickedTones(toned, [])).toEqual([]);
  });

  it("lists repos by name and keeps a ticked one that has no task left", () => {
    const name = (id: string) => ({ r1: "web", r2: "API" })[id] ?? id;
    expect(repoOptions([{ id: "r1", count: 2 }, { id: "r2", count: 1 }], ["gone", "r1"], name)).toEqual([
      { value: "r2", label: "API", count: 1 },
      { value: "gone", label: "gone", count: 0 },
      { value: "r1", label: "web", count: 2 },
    ]);
  });
});
