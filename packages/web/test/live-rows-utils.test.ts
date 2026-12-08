import { describe, expect, it } from "vitest";
import type { ToolItem, UserItem } from "@/components/live-rows/live-rows.types";
import { hasExtras, promptTimerState, toolRowParts } from "@/components/live-rows/live-rows.utils";

const user = (fields: Partial<UserItem> = {}): UserItem => ({ type: "user", text: "hi", reply: false, attachments: [], prompts: [], ...fields });
const tool = (fields: Partial<ToolItem> = {}): ToolItem => ({
  type: "tool",
  callId: "c",
  tool: "Bash",
  summary: "npm test",
  ok: true,
  result: null,
  ...fields,
});

describe("live rows utils", () => {
  it("shows the extras line only when something was sent with the message", () => {
    expect(hasExtras(user())).toBe(false);
    expect(hasExtras(user({ prompts: ["p"] }))).toBe(true);
    expect(hasExtras(user({ skills: ["s"] }))).toBe(true);
  });

  it("times a prompt: ticking while running, the total once ended, nothing otherwise", () => {
    expect(promptTimerState(undefined, undefined, true)).toBeNull();
    expect(promptTimerState(1, undefined, false)).toBeNull();
    expect(promptTimerState(1, undefined, true)).toEqual({ live: true });
    expect(promptTimerState(1, 5, true)).toEqual({ live: false });
  });

  it("opens a tool row only when there's more than its one line", () => {
    expect(toolRowParts(tool())).toEqual({ input: "npm test", output: null, more: false, skill: false });
    expect(toolRowParts(tool({ result: "ok" })).more).toBe(true);
    expect(toolRowParts(tool({ result: "failed", ok: false })).more).toBe(false);
    expect(toolRowParts(tool({ detail: "npm test --all", output: "lots", tool: "Skill" }))).toEqual({
      input: "npm test --all",
      output: "lots",
      more: true,
      skill: true,
    });
  });
});
