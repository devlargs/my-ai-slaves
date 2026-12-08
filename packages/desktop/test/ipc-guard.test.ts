import { describe, expect, it } from "vitest";
import { ipcRefusal } from "../src/main/ipc/ipc-guard";
import { isAppUrl, isExternalUrl } from "../src/main/services/app-url";
import { IPC_EVENT, IPC_INVOKE } from "../src/shared/ipc-channels";

const PORT = 3005;
const page = { fromMainWindow: true, frameUrl: "http://localhost:3005/queue" };

describe("ipcRefusal", () => {
  it("lets the app's own page call without arguments", () => {
    expect(ipcRefusal(page, [], PORT)).toBeNull();
    expect(ipcRefusal({ ...page, frameUrl: "http://127.0.0.1:3005/" }, [], PORT)).toBeNull();
  });

  it("refuses calls from another window or another page", () => {
    expect(ipcRefusal({ ...page, fromMainWindow: false }, [], PORT)).toBe("Not allowed");
    expect(ipcRefusal({ ...page, frameUrl: "https://evil.example/" }, [], PORT)).toBe("Not allowed");
    expect(ipcRefusal({ ...page, frameUrl: "http://localhost:3006/" }, [], PORT)).toBe("Not allowed");
    expect(ipcRefusal({ ...page, frameUrl: "" }, [], PORT)).toBe("Not allowed");
  });

  it("refuses a payload, since no channel takes one", () => {
    expect(ipcRefusal(page, ["/etc/passwd"], PORT)).toBe("This call takes no arguments");
    expect(ipcRefusal(page, [undefined], PORT)).toBe("This call takes no arguments");
  });
});

describe("app urls", () => {
  it("recognises only the app's own origin", () => {
    expect(isAppUrl("http://localhost:3005/x", PORT)).toBe(true);
    expect(isAppUrl("https://localhost:3005/x", PORT)).toBe(false);
    expect(isAppUrl("file:///tmp/x", PORT)).toBe(false);
    expect(isAppUrl("not a url", PORT)).toBe(false);
  });

  it("opens only web and mail links outside the app", () => {
    expect(isExternalUrl("https://github.com")).toBe(true);
    expect(isExternalUrl("mailto:a@b.c")).toBe(true);
    expect(isExternalUrl("file:///Applications")).toBe(false);
    expect(isExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isExternalUrl("nope")).toBe(false);
  });
});

describe("ipc channels", () => {
  it("names every invoke channel once", () => {
    const names = Object.values(IPC_INVOKE);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => n.startsWith("desktop:"))).toBe(true);
    expect(IPC_EVENT.updateState).toBe("desktop:update-state");
  });
});
