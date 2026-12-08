import { describe, expect, it } from "vitest";
import {
  droppedText,
  oneLine,
  progressText,
  rowStep,
  taskFacts,
  toolCallsText,
} from "../src/components/background-tasks/background-tasks.utils";
import type { BackgroundTask } from "../src/lib/store";

const task = (fields: Partial<BackgroundTask>): BackgroundTask =>
  ({ id: "b", description: "", kind: "agent", status: "running", startedAt: 0, items: [], dropped: 0, ...fields }) as BackgroundTask;
const progress = { lastTool: "Grep", tokens: 0, toolUses: 1, durationMs: 0, at: 0 } as unknown as BackgroundTask["progress"];

describe("background tasks utils", () => {
  it("flattens a summary to one line", () => {
    expect(oneLine("# Title\n\n- **one**\n- `two`")).toBe("Title one two");
  });

  it("describes progress", () => {
    expect(progressText(task({}))).toBe("");
    expect(progressText(task({ progress }))).toBe("Grep · 1 tool call");
    expect(toolCallsText(7)).toBe("7 tool calls");
  });

  it("shows progress while running, the summary after", () => {
    expect(rowStep(task({ progress, summary: "**done**" }))).toBe("Grep · 1 tool call");
    expect(rowStep(task({ status: "completed", progress, summary: "**done**" }))).toBe("done");
    expect(rowStep(task({ status: "completed", progress }))).toBe("Grep · 1 tool call");
  });

  it("lists the view's facts", () => {
    expect(taskFacts(task({ status: "completed", startedAt: 0, endedAt: 5000, progress }), 10_000)).toContain("1 tool call");
    expect(taskFacts(task({ progress }), 0)).toContain("last used Grep");
    expect(taskFacts(task({ status: "completed", progress, endedAt: 0 }), 0)).not.toContain("last used");
  });

  it("counts dropped steps", () => {
    expect(droppedText(1)).toBe("1 earlier step dropped");
    expect(droppedText(4)).toBe("4 earlier steps dropped");
  });
});
