import { describe, expect, it } from "vitest";
import { byStatusGroup, filterByStatus, statusCounts } from "../src/lib/queue-order";

const tasks = [
  { id: "a", status: "pending" },
  { id: "b", status: "needs-review" },
  { id: "c", status: "running" },
  { id: "d", status: "pending" },
  { id: "e", status: "draft" },
  { id: "f", status: "interrupted" },
  { id: "g", status: "needs-review" },
  { id: "h", status: "running" },
];

describe("queue status filter", () => {
  it("counts every status, zero included", () => {
    expect(statusCounts(tasks)).toEqual({ running: 2, pending: 2, "needs-review": 2, interrupted: 1, draft: 1 });
  });

  it("keeps only the picked status, in queue order", () => {
    expect(filterByStatus(tasks, "pending").map((t) => t.id)).toEqual(["a", "d"]);
    expect(filterByStatus(tasks, "interrupted").map((t) => t.id)).toEqual(["f"]);
    expect(filterByStatus(tasks, null)).toBe(tasks);
  });

  it("shows running, then pending, then review, then the rest, each in queue order", () => {
    expect(byStatusGroup(filterByStatus(tasks, null)).map((t) => t.id)).toEqual(["c", "h", "a", "d", "b", "g", "e", "f"]);
    expect(tasks.map((t) => t.id)).toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
  });

  it("shows pinned tasks above everything else, in queue order", () => {
    const withPins = tasks.map((t) => (t.id === "g" || t.id === "b" ? { ...t, pinned: true } : t));
    expect(byStatusGroup(withPins).map((t) => t.id)).toEqual(["b", "g", "c", "h", "a", "d", "e", "f"]);
  });
});
