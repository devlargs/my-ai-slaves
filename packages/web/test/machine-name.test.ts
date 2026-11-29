import { localMachineName } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";

describe("localMachineName", () => {
  it("names the machine after its platform", () => {
    expect(localMachineName("darwin")).toBe("Mac");
    expect(localMachineName("MacIntel")).toBe("Mac");
    expect(localMachineName("macOS")).toBe("Mac");
    expect(localMachineName("win32")).toBe("PC");
    expect(localMachineName("Win32")).toBe("PC");
    expect(localMachineName("Windows")).toBe("PC");
    expect(localMachineName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("PC");
    expect(localMachineName("linux")).toBe("computer");
    expect(localMachineName("")).toBe("computer");
  });
});
