import { describe, expect, it } from "vitest";
import { lastWindow, quietText, streamingBlocks, turnState } from "@/components/live-output/live-output.utils";
import type { LiveItem } from "@/lib/store";

const user: LiveItem = { type: "user", text: "do it", reply: false, attachments: [], prompts: [], at: 1 };
const pendingTool: LiveItem = { type: "tool", callId: "t", tool: "Bash", summary: "x", ok: null, result: null };

describe("live output utils", () => {
  it("keeps the last rows and counts the hidden ones", () => {
    expect(lastWindow([1, 2, 3], 5)).toEqual({ hidden: 0, shown: [1, 2, 3] });
    expect(lastWindow([1, 2, 3, 4], 2)).toEqual({ hidden: 2, shown: [3, 4] });
  });

  it("says the agent is working only while running with nothing streaming or pending in this turn", () => {
    expect(turnState([user], true, "")).toEqual({ working: true, current: user, currentPrompt: 0 });
    expect(turnState([user], true, "typing").working).toBe(false);
    expect(turnState([user, pendingTool], true, "").working).toBe(false);
    // A call cut off in an earlier turn doesn't count.
    expect(turnState([pendingTool, user], true, "").working).toBe(true);
    expect(turnState([user], false, "")).toEqual({ working: false, current: user, currentPrompt: -1 });
    expect(turnState([{ ...user, endedAt: 2 }], true, "").currentPrompt).toBe(-1);
  });

  it("splits a streaming reply at blank lines outside code fences", () => {
    expect(streamingBlocks("one\n\ntwo")).toEqual(["one\n", "two"]);
    expect(streamingBlocks("```\na\n\nb\n```")).toEqual(["```\na\n\nb\n```"]);
    expect(streamingBlocks("")).toEqual([]);
  });

  it("says when the CLI last wrote", () => {
    expect(quietText(1000)).toBe("the CLI is writing");
    expect(quietText(30_000)).toBe("last output 30s ago");
    expect(quietText(3 * 60_000)).toBe("no output from the CLI for 3m 00s");
  });
});
