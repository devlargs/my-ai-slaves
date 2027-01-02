import { describe, expect, it } from "vitest";
import { queueCountsTitle, queueTally, routeFromHash } from "../src/components/app-shell/app-shell.utils";

describe("routeFromHash", () => {
  it("reads the page from the hash, ignoring its query", () => {
    expect(routeFromHash("#/repos")).toBe("repos");
    expect(routeFromHash("#repos?repo=x")).toBe("repos");
    expect(routeFromHash("#/scripts")).toBe("scripts");
  });

  it("falls back to the queue", () => {
    expect(routeFromHash("")).toBe("queue");
    expect(routeFromHash("#/nope")).toBe("queue");
  });
});

describe("queueTally", () => {
  it("counts the queue, the running and the reviewable tasks", () => {
    const tasks = [
      { status: "running", mode: "ask" },
      { status: "needs-review", mode: "auto" },
      { status: "needs-review", mode: "plan" },
      { status: "running", mode: "auto" },
    ] as const;
    expect(queueTally(tasks)).toEqual({ total: 4, running: 2, review: 1, answered: 1 });
    expect(queueTally([...tasks, { status: "draft", mode: "auto", backlog: true }]).total).toBe(4);
    expect(queueTally([])).toEqual({ total: 0, running: 0, review: 0, answered: 0 });
  });
});

describe("queueCountsTitle", () => {
  it("mentions review only when some wait for it", () => {
    expect(queueCountsTitle(3, 0, 0)).toBe("3 in the queue");
    expect(queueCountsTitle(3, 1, 0)).toBe("3 in the queue · 1 waiting for review");
    expect(queueCountsTitle(3, 0, 2)).toBe("3 in the queue · 2 answered");
  });
});
