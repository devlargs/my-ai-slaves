import { describe, expect, it } from "vitest";
import { byLatest, byStatusGroup, filterByStatus, lastSentAt, statusCounts } from "../src/lib/queue-order";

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
    expect(statusCounts(tasks)).toEqual({ pinned: 0, running: 2, pending: 2, "needs-review": 2, interrupted: 1, draft: 1 });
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

  it("the Pinned filter keeps pinned tasks of any status, in queue order", () => {
    const withPins = tasks.map((t) => (t.id === "g" || t.id === "b" || t.id === "f" ? { ...t, pinned: true } : t));
    expect(statusCounts(withPins).pinned).toBe(3);
    expect(filterByStatus(withPins, "pinned").map((t) => t.id)).toEqual(["b", "f", "g"]);
  });

  it("the Review filter leaves pinned tasks out; the other statuses keep them", () => {
    const withPins = tasks.map((t) => (t.id === "g" || t.id === "h" ? { ...t, pinned: true } : t));
    expect(statusCounts(withPins)).toMatchObject({ pinned: 2, "needs-review": 1, running: 2 });
    expect(filterByStatus(withPins, "needs-review").map((t) => t.id)).toEqual(["b"]);
    expect(filterByStatus(withPins, "running").map((t) => t.id)).toEqual(["c", "h"]);
  });
});

describe("queue sorted by latest", () => {
  const t = (id: string, createdAt: string, replies: string[] = [], pinned = false) => ({
    id,
    createdAt,
    replies: replies.map((at) => ({ at })),
    pinned,
  });

  it("takes a later reply over the queued time", () => {
    expect(lastSentAt(t("a", "2026-12-09T09:00:00.000Z", ["2026-12-09T11:00:00.000Z", "2026-12-09T10:00:00.000Z"]))).toBe(
      "2026-12-09T11:00:00.000Z",
    );
    expect(lastSentAt(t("b", "2026-12-09T09:00:00.000Z"))).toBe("2026-12-09T09:00:00.000Z");
  });

  it("lists newest first, pinned tasks included, ties in queue order", () => {
    const tasks = [
      t("a", "2026-12-09T09:00:00.000Z", ["2026-12-09T11:00:00.000Z"]),
      t("p", "2026-12-08T09:00:00.000Z", [], true),
      t("b", "2026-12-09T10:00:00.000Z"),
      t("c", "2026-12-09T10:00:00.000Z"),
    ];
    expect(byLatest(tasks).map((x) => x.id)).toEqual(["a", "b", "c", "p"]);
    expect(tasks.map((x) => x.id)).toEqual(["a", "p", "b", "c"]);
  });
});
