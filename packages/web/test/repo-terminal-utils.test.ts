import { describe, expect, it } from "vitest";
import { browserHandlesKey, statusText, terminalTheme } from "../src/components/repo-terminal/repo-terminal.utils";

const press = (key: string, mods: { ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean } = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...mods,
});

describe("repo terminal utils", () => {
  it("on Windows Ctrl+V pastes, and Ctrl+C copies only a selection", () => {
    expect(browserHandlesKey(press("v", { ctrlKey: true }), false, false)).toBe(true);
    expect(browserHandlesKey(press("c", { ctrlKey: true }), false, true)).toBe(true);
    expect(browserHandlesKey(press("c", { ctrlKey: true }), false, false)).toBe(false);
    expect(browserHandlesKey(press("r", { ctrlKey: true }), false, true)).toBe(false);
    expect(browserHandlesKey(press("v", { ctrlKey: true, altKey: true }), false, false)).toBe(false);
    expect(browserHandlesKey(press("v"), false, false)).toBe(false);
  });

  it("on a Mac Ctrl keys always go to the shell", () => {
    expect(browserHandlesKey(press("c", { ctrlKey: true }), true, true)).toBe(false);
    expect(browserHandlesKey(press("v", { ctrlKey: true }), true, false)).toBe(false);
  });

  it("says how the shell ended", () => {
    expect(statusText("ended", 0)).toBe("Ended.");
    expect(statusText("ended", null)).toBe("Ended.");
    expect(statusText("ended", 3)).toBe("Ended (exit code 3).");
  });

  it("takes its colours from the tokens", () => {
    expect(terminalTheme((name) => `<${name}>`)).toMatchObject({ background: "<--color-paper>", foreground: "<--color-ink>" });
  });
});
