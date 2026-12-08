import type { CloudStatus } from "@my-ai-slaves/shared";
import { describe, expect, it } from "vitest";
import { BLANK_CONFIG } from "../src/components/cloud-sync/cloud-sync.types";
import {
  canSignIn,
  configComplete,
  configDirty,
  errorText,
  indicatorTitle,
  isSignedIn,
  isTrouble,
} from "../src/components/cloud-sync/cloud-sync.utils";

const config = { apiKey: "k", authDomain: "a.firebaseapp.com", projectId: "p", appId: "1:2:web:3" };

describe("cloud sync utils", () => {
  it("errorText reads an error's message, or stringifies anything else", () => {
    expect(errorText(new Error("bad password"))).toBe("bad password");
    expect(errorText("offline")).toBe("offline");
  });

  it("isSignedIn needs an email and a state past signed-out", () => {
    expect(isSignedIn({ email: "a@b.c", state: "synced" } as CloudStatus)).toBe(true);
    expect(isSignedIn({ email: null, state: "synced" } as CloudStatus)).toBe(false);
    expect(isSignedIn({ email: "a@b.c", state: "signed-out" } as CloudStatus)).toBe(false);
  });

  it("configDirty compares with the saved config, or a blank one", () => {
    expect(configDirty({ ...BLANK_CONFIG }, null)).toBe(false);
    expect(configDirty({ ...config }, config)).toBe(false);
    expect(configDirty({ ...config, appId: "x" }, config)).toBe(true);
    expect(configDirty({ ...BLANK_CONFIG, apiKey: "k" }, null)).toBe(true);
  });

  it("configComplete needs every field filled in", () => {
    expect(configComplete(config)).toBe(true);
    expect(configComplete({ ...config, projectId: "  " })).toBe(false);
  });

  it("canSignIn needs the config, an email, a 6+ character password and no request waiting", () => {
    expect(canSignIn(true, "a@b.c", "123456", false)).toBe(true);
    expect(canSignIn(false, "a@b.c", "123456", false)).toBe(false);
    expect(canSignIn(true, "  ", "123456", false)).toBe(false);
    expect(canSignIn(true, "a@b.c", "12345", false)).toBe(false);
    expect(canSignIn(true, "a@b.c", "123456", true)).toBe(false);
  });

  it("isTrouble flags error, offline and needs-choice", () => {
    expect(isTrouble("error")).toBe(true);
    expect(isTrouble("offline")).toBe(true);
    expect(isTrouble("needs-choice")).toBe(true);
    expect(isTrouble("synced")).toBe(false);
    expect(isTrouble("syncing")).toBe(false);
  });

  it("indicatorTitle adds the error when there is one", () => {
    expect(indicatorTitle({ state: "synced", error: null })).toBe("Synced");
    expect(indicatorTitle({ state: "error", error: "quota" })).toBe("Sync error: quota");
  });
});
