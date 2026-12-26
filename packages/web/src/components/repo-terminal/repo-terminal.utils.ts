import type { TerminalKey, TerminalStatus } from "@/components/repo-terminal/repo-terminal.types";

/**
 * Whether the browser handles a key instead of the shell: on Windows Ctrl+V pastes, and Ctrl+C copies
 * while text is selected (otherwise it interrupts). A Mac copies and pastes with ⌘, which the shell never gets.
 */
export function browserHandlesKey(e: TerminalKey, isMac: boolean, hasSelection: boolean): boolean {
  if (isMac || !e.ctrlKey || e.altKey || e.metaKey) return false;
  const key = e.key.toLowerCase();
  return key === "v" || (key === "c" && hasSelection);
}

/** What the dialog says under the repo's name. */
export function statusText(status: TerminalStatus, exitCode: number | null): string {
  if (status === "starting") return "Starting…";
  if (status === "running") return "Keeps running when you close this; ends when the app quits.";
  if (status === "closed") return "This repo isn't available any more.";
  return exitCode ? `Ended (exit code ${exitCode}).` : "Ended.";
}

/** The terminal's colours from the design tokens (`token` reads a CSS variable). */
export function terminalTheme(token: (name: string) => string): Record<string, string> {
  return {
    background: token("--color-paper"),
    foreground: token("--color-ink"),
    cursor: token("--color-signal"),
    cursorAccent: token("--color-paper"),
    selectionBackground: token("--color-rule-strong"),
  };
}
