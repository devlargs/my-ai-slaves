import type { ActivityEntry } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { latestFirstRunStart } from "@/lib/first-run";

const entry = (event: string, data?: Record<string, unknown>) => ({ event, data }) as unknown as ActivityEntry;

describe("latestFirstRunStart", () => {
  it("is undefined until the task has run", () => {
    expect(latestFirstRunStart([])).toBeUndefined();
    expect(latestFirstRunStart([entry("queued")])).toBeUndefined();
  });

  it("skips replies and picks the latest first run", () => {
    const first = entry("started", { prompt: "one" });
    const again = entry("started", { prompt: "two" });
    const reply = entry("started", { kind: "reply", prompt: "more" });
    expect(latestFirstRunStart([entry("queued"), first, reply])).toBe(first);
    expect(latestFirstRunStart([first, again, reply])).toBe(again);
    expect(latestFirstRunStart([reply])).toBeUndefined();
  });
});
