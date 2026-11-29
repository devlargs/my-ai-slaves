import { describe, expect, it } from "vitest";
import { replyModeDefault } from "../src/pages/queue/modes";

describe("replyModeDefault", () => {
  it("starts a planned task's reply on Auto so an approved plan is carried out", () => {
    expect(replyModeDefault("plan")).toBe("auto");
  });
  it("keeps Ask and Auto", () => {
    expect(replyModeDefault("ask")).toBe("ask");
    expect(replyModeDefault("auto")).toBe("auto");
  });
});
