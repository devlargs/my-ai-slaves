import type { TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { canGoToBacklog, editable, queuedReply, replyCancellable, replyNote, reorderTasks, sortableIds, taskRepos } from "@/pages/queue/queue-list.utils";
import { withoutBacklog } from "@/pages/queue/queue-page.utils";

const task = (id: string, status = "pending", fields: Partial<TaskView> = {}): TaskView =>
  ({ id, status, replies: [], pendingReply: null, repo: "r", extraRepos: [], ...fields }) as unknown as TaskView;

describe("queue list utils", () => {
  it("lets a message go back to the composer until the conversation moved on", () => {
    expect(editable(task("a", "pending"))).toBe(true);
    expect(editable(task("a", "running"))).toBe(true);
    expect(editable(task("a", "needs-review"))).toBe(false);
    expect(editable(task("a", "interrupted", { pendingReply: "more" }))).toBe(false);
    expect(editable(task("a", "pending", { replies: [{}] as TaskView["replies"] }))).toBe(false);
  });

  it("shows and cancels a reply that waits for the run as well as a queued one", () => {
    const waitingReply = { at: "x", message: "after this", attachments: [], promptIds: [] };
    expect(editable(task("a", "running", { waitingReply }))).toBe(false);
    expect(queuedReply(task("a", "running", { waitingReply }))).toBe("after this");
    expect(queuedReply(task("a", "running", { pendingReply: "now", waitingReply }))).toBe("after this");
    expect(queuedReply(task("a", "pending", { pendingReply: "now" }))).toBe("now");
    expect(queuedReply(task("a", "running"))).toBeNull();
    expect(replyCancellable(task("a", "running", { waitingReply }))).toBe(true);
    expect(replyCancellable(task("a", "pending", { pendingReply: "now" }))).toBe(true);
    expect(replyCancellable(task("a", "running", { pendingReply: "now" }))).toBe(false);
    expect(replyCancellable(task("a", "needs-review"))).toBe(false);
  });

  it("says when a reply is sent", () => {
    expect(replyNote(true, true)).toBe("Sent when the current run ends.");
    expect(replyNote(true, false)).toBe("Continues the same session. Base and repo prompts aren't re-sent.");
    expect(replyNote(false, false)).toBe("Starts a new session in the queue.");
  });

  it("only pending tasks are sortable, and none while filtered", () => {
    const tasks = [task("a"), task("b", "running"), task("c")];
    expect([...sortableIds(tasks, true)]).toEqual(["a", "c"]);
    expect(sortableIds(tasks, false).size).toBe(0);
  });

  it("reorders by ids, dropping unknown ones", () => {
    expect(reorderTasks([task("a"), task("b")], ["b", "x", "a"]).map((t) => t.id)).toEqual(["b", "a"]);
  });

  it("keeps the tasks an order doesn't name (the backlog)", () => {
    expect(reorderTasks([task("a"), task("later", "draft", { backlog: true }), task("b")], ["b", "a"]).map((t) => t.id)).toEqual(["b", "a", "later"]);
  });

  it("offers the backlog for a repo's draft that isn't in the composer", () => {
    expect(canGoToBacklog(task("a", "draft"), false)).toBe(true);
    expect(canGoToBacklog(task("a", "draft"), true)).toBe(false);
    expect(canGoToBacklog(task("a", "draft", { repo: "_none" }), false)).toBe(false);
    expect(canGoToBacklog(task("a", "pending"), false)).toBe(false);
  });

  it("leaves the backlog out of the Queue page", () => {
    expect(withoutBacklog([task("a", "draft"), task("b", "draft", { backlog: true })]).map((t) => t.id)).toEqual(["a"]);
  });

  it("lists every repo of a task, main first", () => {
    expect(taskRepos(task("a", "pending", { extraRepos: [{ repo: "r2", promptIds: [] }] as TaskView["extraRepos"] }))).toEqual(["r", "r2"]);
  });
});
