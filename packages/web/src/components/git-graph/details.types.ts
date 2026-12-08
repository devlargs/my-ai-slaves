/** Which list of the WIP panel a file was opened from. */
export type WipSection = "conflicted" | "unstaged" | "staged";

/** The file open from the WIP panel, and its list. */
export interface WipOpenFile {
  section: WipSection;
  path: string;
}

/** The summary line's soft limit; the counter goes negative past it, like GitKraken's. */
export const SUMMARY_LIMIT = 72;
