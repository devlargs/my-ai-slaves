import type { TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { nextAfterRemoval, shownQueue, statusChips } from "@/pages/queue/queue-page.utils";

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

  it("lists All, then each status with its count", () => {
    const chips = statusChips(3, { pinned: 0, running: 1, pending: 2, "needs-review": 0, interrupted: 0, draft: 0 });
    expect(chips[0]).toEqual({ key: null, label: "All", count: 3 });
    expect(chips.map((c) => c.label)).toEqual(["All", "Pinned", "Running", "Pending", "Review", "Interrupted", "Draft"]);
    expect(chips[3]?.count).toBe(2);
  });
});
