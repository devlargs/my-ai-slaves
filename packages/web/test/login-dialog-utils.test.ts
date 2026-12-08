import type { LoginState } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import {
  closeLabel,
  codeRejected,
  endedText,
  flowStatus,
  isFinal,
  startErrorText,
} from "../src/components/login-dialog/login-dialog.utils";

const login = (fields: Partial<LoginState>): LoginState => ({ loginId: "l", status: "open-url", message: null, ...fields }) as LoginState;

describe("login dialog utils", () => {
  it("knows the final states", () => {
    expect(isFinal("success")).toBe(true);
    expect(isFinal("cancelled")).toBe(true);
    expect(isFinal("verifying")).toBe(false);
  });

  it("derives the flow's status", () => {
    expect(flowStatus(null, null)).toBe("starting");
    expect(flowStatus(null, "nope")).toBe("failed");
    expect(flowStatus(login({ status: "verifying" }), "nope")).toBe("verifying");
  });

  it("spots a rejected code", () => {
    expect(codeRejected("That code didn't work")).toBe(true);
    expect(codeRejected(null)).toBe(false);
  });

  it("explains a failed start", () => {
    expect(startErrorText(new Error("busy"))).toBe("busy");
    expect(startErrorText(42)).toBe("The login couldn't start.");
  });

  it("words the end and the close button", () => {
    expect(endedText(login({ message: "bad" }), "x", "failed")).toBe("bad");
    expect(endedText(null, "x", "failed")).toBe("x");
    expect(endedText(null, null, "failed")).toBe("Login failed.");
    expect(endedText(null, null, "cancelled")).toBe("Login cancelled.");
    expect(closeLabel("success")).toBe("Done");
    expect(closeLabel("failed")).toBe("Close");
    expect(closeLabel("open-url")).toBe("Cancel");
  });
});
