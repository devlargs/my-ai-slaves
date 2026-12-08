import { describe, expect, it } from "vitest";
import { errorText, otherName, takeOverLabel, tasksText } from "../src/components/active-machine-lock/active-machine-lock.utils";
import { ApiRequestError } from "../src/lib/api";

describe("active machine lock utils", () => {
  it("names the other machine by kind, or in full when it's the same kind", () => {
    expect(otherName(null, { machineName: "Mac" })).toBe("another computer");
    expect(otherName({ kind: "PC", name: "Box (PC)" }, { machineName: "Mac" })).toBe("your PC");
    expect(otherName({ kind: "Mac", name: "Air (Mac)" }, { machineName: "Mac" })).toBe("Air (Mac)");
    expect(otherName({ kind: "computer", name: "" }, { machineName: "Mac" })).toBe("another computer");
  });

  it("counts tasks", () => {
    expect(tasksText(1)).toBe("1 task is");
    expect(tasksText(2)).toBe("2 tasks are");
  });

  it("reads an error's message", () => {
    expect(errorText(new ApiRequestError(423, "locked"))).toBe("locked");
    expect(errorText(new Error("boom"))).toBe("boom");
    expect(errorText("plain")).toBe("plain");
  });

  it("labels Take over here", () => {
    expect(takeOverLabel({ takeOverPending: false }, null)).toBe("Take over here");
    expect(takeOverLabel({ takeOverPending: false }, "take-over")).toBe("Taking over…");
    expect(takeOverLabel({ takeOverPending: true }, null)).toBe("Taking over…");
    expect(takeOverLabel({ takeOverPending: true, offline: true }, null)).toBe("Waiting for Firebase…");
  });
});
