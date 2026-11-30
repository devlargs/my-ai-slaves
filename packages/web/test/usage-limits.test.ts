import { describe, expect, it } from "vitest";
import { usageWindowView } from "@/lib/usage-limits";

const now = new Date(2026, 10, 30, 14, 0); // Mon Nov 30 2026, 2:00 PM local

describe("usageWindowView", () => {
  it("shows today's reset as a time", () => {
    const view = usageWindowView({ utilization: 0.02, resetsAt: new Date(2026, 10, 30, 20, 0).toISOString() }, now, "en-US");
    expect(view).toEqual({ percent: 2, resets: "Resets at 8:00 PM", tone: "normal" });
  });

  it("names the weekday within the week, the date further out", () => {
    expect(usageWindowView({ utilization: 0, resetsAt: new Date(2026, 11, 4, 2, 0).toISOString() }, now, "en-US").resets).toBe(
      "Resets Friday 2:00 AM",
    );
    expect(usageWindowView({ utilization: 0, resetsAt: new Date(2026, 11, 9, 2, 0).toISOString() }, now, "en-US").resets).toBe(
      "Resets Dec 9, 2:00 AM",
    );
  });

  it("colors high usage and caps the bar at 100", () => {
    const at = new Date(2026, 10, 30, 20, 0).toISOString();
    expect(usageWindowView({ utilization: 0.8, resetsAt: at }, now).tone).toBe("warning");
    expect(usageWindowView({ utilization: 1.3, resetsAt: at }, now)).toMatchObject({ percent: 100, tone: "danger" });
  });

  it("reads a window whose reset has passed as empty", () => {
    const view = usageWindowView({ utilization: 0.9, resetsAt: new Date(2026, 10, 30, 13, 0).toISOString() }, now);
    expect(view.percent).toBe(0);
    expect(view.tone).toBe("normal");
  });
});
