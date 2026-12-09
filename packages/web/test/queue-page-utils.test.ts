import type { TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  canClear,
  DEFAULT_QUEUE_VIEW,
  nextAfterRemoval,
  pickStatus,
  shownQueue,
  statusChips,
  toggleLatest,
} from "@/pages/queue/queue-page.utils";

const task = (id: string, status = "pending", fields: Partial<TaskView> = {}): TaskView =>
  ({ id, status, title: id, message: "", repo: "r", extraRepos: [], currentAccount: null, pendingReply: null, ...fields }) as unknown as TaskView;

describe("queue page utils", () => {
  it("opens the next task when the open one leaves, else the one before, skipping drafts", () => {
    const before = [task("a"), task("b"), task("c", "draft"), task("d")];
    expect(nextAfterRemoval(before, [task("a"), task("c", "draft"), task("d")], "b")).toBe("d");
    expect(nextAfterRemoval(before, [task("a"), task("b")], "d")).toBe("b");
    expect(nextAfterRemoval(before, [task("c", "draft")], "a")).toBeNull();
  });

  it("keeps the selection while the open task is still there or wasn't listed", () => {
    expect(nextAfterRemoval([task("a")], [task("a")], "a")).toBeUndefined();
    expect(nextAfterRemoval([task("a")], [], "x")).toBeUndefined();
    expect(nextAfterRemoval([task("a")], [], null)).toBeUndefined();
  });

  it("filters by status and search (repo names too), running first", () => {
    const tasks = [task("p", "pending"), task("run", "running"), task("rev", "needs-review", { repo: "r2" })];
    const name = (id: string) => (id === "r2" ? "Website" : id);
    expect(shownQueue(tasks, "", null, name).map((t) => t.id)).toEqual(["run", "p", "rev"]);
    expect(shownQueue(tasks, "website", null, name).map((t) => t.id)).toEqual(["rev"]);
    expect(shownQueue(tasks, "", "pending", name).map((t) => t.id)).toEqual(["p"]);
  });

  it("sorted by latest: every status (the status filter ignored), newest sent first, search still applies", () => {
    const tasks = [
      task("a", "needs-review", { createdAt: "2026-12-09T09:00:00.000Z", replies: [{ at: "2026-12-09T11:00:00.000Z" }] } as never),
      task("b", "pending", { createdAt: "2026-12-09T10:00:00.000Z", replies: [] } as never),
      task("c", "running", { createdAt: "2026-12-09T08:00:00.000Z", replies: [], title: "login" } as never),
    ];
    const name = (id: string) => id;
    expect(shownQueue(tasks, "", "pending", name, "latest").map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(shownQueue(tasks, "login", null, name, "latest").map((t) => t.id)).toEqual(["c"]);
    expect(shownQueue(tasks, "", null, name, "grouped").map((t) => t.id)).toEqual(["c", "b", "a"]);
  });

  it("keeps Latest and a status chip from both applying, and offers Clear only off the default", () => {
    expect(toggleLatest({ status: "needs-review", sort: "grouped" })).toEqual({ status: null, sort: "latest" });
    expect(toggleLatest({ status: null, sort: "latest" })).toEqual(DEFAULT_QUEUE_VIEW);
    expect(pickStatus("pending")).toEqual({ status: "pending", sort: "grouped" });
    expect(canClear(DEFAULT_QUEUE_VIEW)).toBe(false);
    expect(canClear(pickStatus("draft"))).toBe(true);
    expect(canClear(toggleLatest(DEFAULT_QUEUE_VIEW))).toBe(true);
  });

  it("lists All, then each status with its count", () => {
    const chips = statusChips(3, { pinned: 0, running: 1, pending: 2, "needs-review": 0, interrupted: 0, draft: 0 });
    expect(chips[0]).toEqual({ key: null, label: "All", count: 3 });
    expect(chips.map((c) => c.label)).toEqual(["All", "Pinned", "Running", "Pending", "Review", "Interrupted", "Draft"]);
    expect(chips[3]?.count).toBe(2);
  });
});
