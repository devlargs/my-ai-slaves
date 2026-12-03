import { describe, expect, it } from "vitest";
import { runningFirst } from "../src/lib/queue-order";

const t = (id: string, status: string) => ({ id, status });

describe("runningFirst", () => {
  it("puts every running task at the top, keeping queue order on both sides", () => {
    const tasks = [t("a", "needs-review"), t("b", "running"), t("c", "pending"), t("d", "draft"), t("e", "running")];
    expect(runningFirst(tasks).map((x) => x.id)).toEqual(["b", "e", "a", "c", "d"]);
  });

  it("returns the same list when nothing runs", () => {
    const tasks = [t("a", "pending"), t("b", "needs-review")];
    expect(runningFirst(tasks)).toBe(tasks);
  });
});
