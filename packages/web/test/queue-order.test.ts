import { describe, expect, it } from "vitest";
import { filterByStatus, runningFirst, statusCounts } from "../src/lib/queue-order";

const tasks = [
  { id: "a", status: "pending" },
  { id: "b", status: "needs-review" },
  { id: "c", status: "running" },
  { id: "d", status: "pending" },
  { id: "e", status: "draft" },
];

describe("queue status filter", () => {
  it("counts every status, zero included", () => {
    expect(statusCounts(tasks)).toEqual({ running: 1, pending: 2, "needs-review": 1, interrupted: 0, draft: 1 });
  });

  it("keeps only the picked status, in queue order", () => {
    expect(filterByStatus(tasks, "pending").map((t) => t.id)).toEqual(["a", "d"]);
    expect(filterByStatus(tasks, "interrupted")).toEqual([]);
    expect(filterByStatus(tasks, null)).toBe(tasks);
  });

  it("still puts running tasks first", () => {
    expect(runningFirst(filterByStatus(tasks, null)).map((t) => t.id)).toEqual(["c", "a", "b", "d", "e"]);
  });
});
