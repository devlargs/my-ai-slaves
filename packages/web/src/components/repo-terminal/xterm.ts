// Loaded with import() when a terminal opens, so the page doesn't carry xterm.js otherwise.
import "@xterm/xterm/css/xterm.css";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal } from "@xterm/xterm";
import { openUrl } from "@/components/git-graph/open-url";
import type { TerminalSize } from "@/components/repo-terminal/repo-terminal.types";
import { browserHandlesKey, terminalTheme } from "@/components/repo-terminal/repo-terminal.utils";
import { MACHINE } from "@/lib/machine";

/** Prompts such as Starship draw icons only these fonts have; the first one installed here is used for them. */
const ICON_FONTS = [
  "Symbols Nerd Font Mono",
  "MesloLGS NF",
  "MesloLGS Nerd Font Mono",
  "JetBrainsMono Nerd Font Mono",
  "FiraCode Nerd Font Mono",
  "Hack Nerd Font Mono",
  "CaskaydiaCove Nerd Font Mono",
  "JetBrainsMono Nerd Font",
  "FiraCode Nerd Font",
  "Hack Nerd Font",
];

export interface TerminalScreen {
  size: () => TerminalSize;
  focus: () => void;
  write: (text: string) => void;
  /** Clears the screen and draws saved output; nothing is reported as typed until it's drawn. */
  replay: (text: string) => void;
  dispose: () => void;
}

export interface TerminalScreenEvents {
  onInput: (data: string) => void;
  onResize: (size: TerminalSize) => void;
}

function currentTheme(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  return terminalTheme((name) => style.getPropertyValue(name).trim());
}

/** Draws a terminal in `host` that keeps to its size and to the app's light or dark theme. */
export async function openScreen(host: HTMLElement, events: TerminalScreenEvents): Promise<TerminalScreen> {
  const monoFont = getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim();
  const [textFont = "monospace", ...fallbacks] = monoFont.split(",").map((f) => f.trim());
  const fontFamily = [textFont, ...ICON_FONTS.map((f) => `"${f}"`), ...fallbacks].join(", ");
  // The cells are measured once, when it opens: the font has to be there by then.
  await document.fonts.load(`12px ${textFont}`).catch(() => []);
  const term = new Terminal({
    fontFamily,
    fontSize: 12,
    lineHeight: 1.25,
    cursorBlink: false, // nothing animates while idle
    minimumContrastRatio: 4.5, // programs pick colours for a dark screen; keep them readable on the light one
    scrollback: 5000,
    theme: currentTheme(),
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon((_event, url) => openUrl(url)));
  term.attachCustomKeyEventHandler((e) => !browserHandlesKey(e, MACHINE === "Mac", term.hasSelection()));
  term.open(host);
  fit.fit();

  // Saved output can hold questions to the terminal (its position, its type), which xterm answers as
  // if typed. The program that asked is long past them, so the answers must not reach the shell.
  let replaying = 0;
  term.onData((data) => {
    if (replaying === 0) events.onInput(data);
  });
  term.onResize(({ cols, rows }) => events.onResize({ cols, rows }));

  const resized = new ResizeObserver(() => fit.fit());
  resized.observe(host);
  const themed = new MutationObserver(() => {
    term.options.theme = currentTheme();
  });
  themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });

  return {
    size: () => ({ cols: term.cols, rows: term.rows }),
    focus: () => term.focus(),
    write: (text) => term.write(text),
    replay: (text) => {
      replaying++;
      // Through write(), so it stays in order with output not drawn yet.
      term.write(`\x1bc${text}`, () => replaying--);
    },
    dispose: () => {
      resized.disconnect();
      themed.disconnect();
      term.dispose();
    },
  };
}
