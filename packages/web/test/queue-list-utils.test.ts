import type { TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { editable, reorderTasks, sortableIds, taskRepos } from "@/pages/queue/queue-list.utils";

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

  it("only pending tasks are sortable, and none while filtered", () => {
    const tasks = [task("a"), task("b", "running"), task("c")];
    expect([...sortableIds(tasks, true)]).toEqual(["a", "c"]);
    expect(sortableIds(tasks, false).size).toBe(0);
  });

  it("reorders by ids, dropping unknown ones", () => {
    expect(reorderTasks([task("a"), task("b")], ["b", "x", "a"]).map((t) => t.id)).toEqual(["b", "a"]);
  });

  it("lists every repo of a task, main first", () => {
    expect(taskRepos(task("a", "pending", { extraRepos: [{ repo: "r2", promptIds: [] }] as TaskView["extraRepos"] }))).toEqual(["r", "r2"]);
  });
});
