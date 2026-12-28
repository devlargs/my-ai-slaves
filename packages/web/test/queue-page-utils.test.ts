import type { TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  canClear,
  DEFAULT_QUEUE_VIEW,
  nextAfterRemoval,
  noMatchText,
  pickStatuses,
  type QueueView,
  queueRepoCounts,
  shownQueue,
  statusOptions,
  toggleLatest,
} from "@/pages/queue/queue-page.utils";

const view = (fields: Partial<QueueView> = {}): QueueView => ({ ...DEFAULT_QUEUE_VIEW, ...fields });

const task = (id: string, status = "pending", fields: Partial<TaskView> = {}): TaskView =>
  ({ id, status, title: id, message: "", mode: "auto", repo: "r", extraRepos: [], currentAccount: null, pendingReply: null, ...fields }) as unknown as TaskView;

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
    expect(shownQueue(tasks, "", view(), name).map((t) => t.id)).toEqual(["run", "p", "rev"]);
    expect(shownQueue(tasks, "website", view(), name).map((t) => t.id)).toEqual(["rev"]);
    expect(shownQueue(tasks, "", view({ statuses: ["pending"] }), name).map((t) => t.id)).toEqual(["p"]);
  });

  it("sorted by latest: every status (the status filter ignored), newest sent first, search still applies", () => {
    const tasks = [
      task("a", "needs-review", { createdAt: "2026-12-09T09:00:00.000Z", replies: [{ at: "2026-12-09T11:00:00.000Z" }] } as never),
      task("b", "pending", { createdAt: "2026-12-09T10:00:00.000Z", replies: [] } as never),
      task("c", "running", { createdAt: "2026-12-09T08:00:00.000Z", replies: [], title: "login" } as never),
    ];
    const name = (id: string) => id;
    expect(shownQueue(tasks, "", view({ statuses: ["pending"], sort: "latest" }), name).map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(shownQueue(tasks, "login", view({ sort: "latest" }), name).map((t) => t.id)).toEqual(["c"]);
    expect(shownQueue(tasks, "", view(), name).map((t) => t.id)).toEqual(["c", "b", "a"]);
  });

  it("filters by repo (a cross-repo task counts for each), with a status and with Latest", () => {
    const at = { createdAt: "2026-12-09T09:00:00.000Z", replies: [] };
    const tasks = [
      task("a", "pending", { repo: "web", extraRepos: [{ repo: "api", promptIds: [] }], ...at }),
      task("b", "running", { repo: "api", ...at }),
      task("c", "pending", { repo: "docs", ...at }),
    ];
    const name = (id: string) => id;
    const ids = (v: Partial<QueueView>) => shownQueue(tasks, "", view(v), name).map((t) => t.id);
    expect(ids({ repos: ["api"] })).toEqual(["b", "a"]);
    expect(ids({ repos: ["web", "docs"] })).toEqual(["a", "c"]);
    expect(ids({ repos: ["api"], statuses: ["pending"] })).toEqual(["a"]);
    expect(ids({ repos: ["docs"], sort: "latest" })).toEqual(["c"]);
    expect(queueRepoCounts(tasks)).toEqual([
      { id: "web", count: 1 },
      { id: "api", count: 2 },
      { id: "docs", count: 1 },
    ]);
  });

  it("finds an answered task by that word, not as a review", () => {
    const tasks = [task("a", "needs-review", { mode: "ask" }), task("b", "needs-review")];
    expect(shownQueue(tasks, "answered", view(), String).map((t) => t.id)).toEqual(["a"]);
    expect(shownQueue(tasks, "review", view(), String).map((t) => t.id)).toEqual(["b"]);
  });

  it("keeps Latest and a status from both applying, leaves the repos, and offers Clear only off the default", () => {
    expect(toggleLatest(view({ statuses: ["needs-review"], repos: ["web"] }))).toEqual({ statuses: [], repos: ["web"], sort: "latest" });
    expect(toggleLatest(view({ sort: "latest" }))).toEqual(DEFAULT_QUEUE_VIEW);
    expect(pickStatuses(view({ sort: "latest", repos: ["web"] }), ["pending"])).toEqual({ statuses: ["pending"], repos: ["web"], sort: "grouped" });
    expect(canClear(DEFAULT_QUEUE_VIEW)).toBe(false);
    expect(canClear(view({ statuses: ["draft"] }))).toBe(true);
    expect(canClear(view({ repos: ["web"] }))).toBe(true);
    expect(canClear(view({ sort: "latest" }))).toBe(true);
  });

  it("says whether the search or the filters left nothing", () => {
    expect(noMatchText("x", view())).toBe("No task matches your search.");
    expect(noMatchText("", view({ statuses: ["draft"] }))).toBe("No task matches these filters.");
  });

  it("lists each status with its count", () => {
    const options = statusOptions({ pinned: 0, running: 1, pending: 2, "needs-review": 0, answered: 3, interrupted: 0, draft: 0 });
    expect(options.map((o) => o.label)).toEqual(["Pinned", "Running", "Pending", "Review", "Answered", "Interrupted", "Draft"]);
    expect(options[4]).toEqual({ value: "answered", label: "Answered", count: 3, tone: { text: "text-answered-ink" } });
    expect(options.map((o) => o.tone?.text)).toEqual([
      "text-ink-2",
      "text-signal-ink",
      "text-muted-foreground",
      "text-review-ink",
      "text-answered-ink",
      "text-danger-ink",
      "text-muted-foreground",
    ]);
    // Pending and Draft share a colour; the hollow dot tells them apart.
    expect(options.filter((o) => o.tone?.hollow).map((o) => o.value)).toEqual(["pending"]);
  });
});
