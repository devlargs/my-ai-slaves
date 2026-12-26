/** `starting` until the shell answers; `ended` = End or `exit`; `closed` = the repo was hidden meanwhile. */
export type TerminalStatus = "starting" | "running" | "ended" | "closed";

/** The parts of a key press that decide whether the browser or the terminal gets it. */
export interface TerminalKey {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

export interface TerminalSize {
  cols: number;
  rows: number;
}
