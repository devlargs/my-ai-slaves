import { describe, expect, it } from "vitest";
import { NO_LABEL } from "../src/components/repo-picker/repo-picker.types";
import {
  byName,
  collectLabels,
  matchesFilter,
  onlyMatch,
  resolveFilter,
  triggerText,
  whereText,
} from "../src/components/repo-picker/repo-picker.utils";

describe("repo picker utils", () => {
  it("collectLabels keeps the first spelling and sorts by name", () => {
    expect(collectLabels([{ labels: ["Web", "api"] }, { labels: ["web", "App2", "App10"] }])).toEqual([
      "api",
      "App2",
      "App10",
      "Web",
    ]);
  });

  it("byName sorts by name, then machine", () => {
    const repos = [
      { name: "b", host: null },
      { name: "a", host: "box" },
      { name: "A", host: null },
    ];
    expect([...repos].sort(byName)).toEqual([
      { name: "A", host: null },
      { name: "a", host: "box" },
      { name: "b", host: null },
    ]);
  });

  it("resolveFilter keeps a label in use (current spelling) or no-label while some repo has none", () => {
    expect(resolveFilter("WEB", ["api", "web"], false)).toBe("web");
    expect(resolveFilter("gone", ["api"], false)).toBeNull();
    expect(resolveFilter(null, ["api"], false)).toBeNull();
    expect(resolveFilter(NO_LABEL, ["api"], true)).toBe(NO_LABEL);
    expect(resolveFilter(NO_LABEL, ["api"], false)).toBeNull();
  });

  it("matchesFilter: every repo, unlabelled ones, or ones with the label", () => {
    expect(matchesFilter({ labels: [] }, null)).toBe(true);
    expect(matchesFilter({ labels: [] }, NO_LABEL)).toBe(true);
    expect(matchesFilter({ labels: ["Web"] }, NO_LABEL)).toBe(false);
    expect(matchesFilter({ labels: ["Web"] }, "web")).toBe(true);
    expect(matchesFilter({ labels: ["api"] }, "web")).toBe(false);
  });

  it("triggerText names the picked repo, the no-repo choice, or asks for one", () => {
    expect(triggerText({ name: "app", host: null }, false, "No repository")).toBe("app");
    expect(triggerText({ name: "app", host: "box" }, false, "No repository")).toBe("app · box");
    expect(triggerText(undefined, true, "No repository")).toBe("No repository");
    expect(triggerText(undefined, false, "No repository")).toBe("Repository");
  });

  it("whereText says which machine", () => {
    expect(whereText({ host: "box" }, "this Mac")).toBe("on box");
    expect(whereText({ host: null }, "this Mac")).toBe("on this Mac");
  });

  it("onlyMatch returns the single repo a filter leaves", () => {
    const a = { id: "a", labels: ["Solo"] };
    const b = { id: "b", labels: ["shared"] };
    const c = { id: "c", labels: ["Shared"] };
    const d = { id: "d", labels: [] };
    expect(onlyMatch([a, b, c, d], "solo")).toBe(a);
    expect(onlyMatch([a, b, c, d], NO_LABEL)).toBe(d);
    expect(onlyMatch([a, b, c, d], "shared")).toBeUndefined();
    expect(onlyMatch([a, b, c, d], "missing")).toBeUndefined();
    expect(onlyMatch([a, b, c, d], null)).toBeUndefined();
    expect(onlyMatch([a], null)).toBe(a);
  });
});
