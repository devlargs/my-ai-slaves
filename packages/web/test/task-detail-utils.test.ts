import type { ActivityEntry, TaskView } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { firstRunSummary, taskFlags } from "@/pages/queue/task-detail.utils";

const task = (fields: Partial<TaskView>): TaskView =>
  ({ status: "needs-review", mode: "auto", checkout: null, branch: null, pinned: false, session: null, ...fields }) as unknown as TaskView;
const started = (data: Record<string, unknown>, fields: Partial<ActivityEntry> = {}): ActivityEntry => ({
  at: "2026-01-01T00:00:00.000Z",
  taskId: "t",
  repo: "r",
  account: "work",
  event: "started",
  detail: "",
  data,
  ...fields,
});

describe("task detail utils", () => {
  it("offers the diff only for an editing run waiting for review", () => {
    const checkout = { ref: "main", commit: "abc" } as TaskView["checkout"];
    expect(taskFlags(task({ checkout })).reviewable).toBe(true);
    expect(taskFlags(task({ checkout, mode: "plan" }))).toMatchObject({ readOnly: true, reviewable: false });
    expect(taskFlags(task({ checkout, status: "running" })).reviewable).toBe(false);
  });

  it("shows the reply box for a review, a run to follow up, or an interrupted run with a session, pinned or not", () => {
    expect(taskFlags(task({})).replyable).toBe(true);
    expect(taskFlags(task({})).replyWaits).toBe(false);
    expect(taskFlags(task({ pinned: true })).replyable).toBe(true);
    expect(taskFlags(task({ status: "running" }))).toMatchObject({ replyable: true, replyWaits: true });
    expect(taskFlags(task({ status: "pending", pendingReply: null }))).toMatchObject({ replyable: true, replyWaits: true });
    // One reply at a time: a queued or waiting reply hides the box until it is sent or cancelled.
    expect(taskFlags(task({ status: "pending", pendingReply: "more" })).replyable).toBe(false);
    expect(taskFlags(task({ status: "running", waitingReply: { at: "x", message: "m", attachments: [], promptIds: [] } })).replyable).toBe(false);
    expect(taskFlags(task({ status: "interrupted" })).replyable).toBe(false);
    expect(taskFlags(task({ status: "interrupted", session: { provider: "claude-code", account: "a", sessionId: "s" } })).replyable).toBe(true);
  });

  it("is null before the first run", () => {
    expect(firstRunSummary([])).toBeNull();
    expect(firstRunSummary([started({ kind: "reply" })])).toBeNull();
  });

  it("summarizes the first run: layers, repo and saved prompts, skills, replies since", () => {
    const summary = firstRunSummary([
      started({
        prompt: "the text",
        layers: [
          { name: "global", included: true },
          { name: "repo", included: true },
          { name: "message", included: false },
        ],
        repoPrompts: [{ repo: "r", name: "style" }, { repo: "other", name: "api" }],
        boundPrompts: [{ name: "review" }],
        skills: ["deploy"],
      }),
      started({ kind: "reply" }),
    ]);
    expect(summary).toEqual({
      account: "work",
      included: ["global", "repo"],
      repoPrompts: "style, other: api",
      boundPrompts: "review",
      skills: ["deploy"],
      prompt: "the text",
      replies: 1,
    });
  });

  it("leaves the repo prompts out of an older entry that doesn't list them", () => {
    expect(firstRunSummary([started({})])).toMatchObject({ repoPrompts: null, included: [], skills: [], prompt: "" });
  });
});
