import { describe, expect, it } from "vitest";
import type { BackgroundTask, LiveItem } from "@/lib/store";
import { workingReason } from "@/lib/working-reason";

const idle = { background: [], compacting: false, turnEnded: false };
const user: LiveItem = { type: "user", text: "do it", reply: false, attachments: [], prompts: [] };
const init: LiveItem = { type: "init", model: "m", permissionMode: "auto", sessionId: "s" };
const tool: LiveItem = { type: "tool", callId: "t", tool: "Bash", summary: "npm test", ok: true, result: "ok" };

describe("workingReason", () => {
  it("follows the run: starting, first reply, after a tool, thinking", () => {
    expect(workingReason([user], idle)).toBe("Starting the CLI");
    expect(workingReason([user, init], idle)).toBe("Waiting for the model's first reply");
    expect(workingReason([user, init, tool, { type: "file-edit", path: "a" }], idle)).toBe("Thinking about what Bash returned");
    expect(workingReason([user, init, { type: "message", text: "hm" }], idle)).toBe("Thinking");
    expect(workingReason([user, init, { type: "warning", text: "API retry 2/10 (overloaded)" }], idle)).toBe("Retrying the model's API");
  });

  it("only this prompt's output counts", () => {
    expect(workingReason([user, init, tool, { ...user, reply: true }], idle)).toBe("Starting the CLI");
  });

  it("names what the CLI waits on: background tasks, compaction, its exit after the agent is done", () => {
    const task = (id: string, description: string, status: BackgroundTask["status"] = "running"): BackgroundTask => ({
      id,
      description,
      kind: "agent",
      status,
      startedAt: 0,
      items: [],
      dropped: 0,
    });
    const background = [task("a", "Mine chunk 00"), task("b", "Mine chunk 01")];
    // Only the ones still running are waited on.
    expect(workingReason([user, init], { ...idle, background: [task("c", "Done one", "completed"), ...background] })).toBe(
      "Waiting on 2 background tasks: Mine chunk 00, Mine chunk 01",
    );
    expect(workingReason([user, init], { ...idle, background: [task("c", "Done one", "completed")] })).toBe("Waiting for the model's first reply");
    expect(workingReason([user, init], { ...idle, background })).toBe("Waiting on 2 background tasks: Mine chunk 00, Mine chunk 01");
    expect(workingReason([user, init], { ...idle, background: background.slice(0, 1) })).toBe("Waiting on 1 background task: Mine chunk 00");
    expect(workingReason([user, init], { ...idle, compacting: true, background })).toBe("Compacting the conversation (it got too long for the model)");
    expect(workingReason([user, init], { ...idle, turnEnded: true })).toBe("The agent is done; waiting for the CLI to exit");
  });
});
