/** The `index` revision the server gives a file it left out for size (repo-git.ts, TOO_LARGE_REVISION). */
export const TOO_LARGE = "too-large";

/** A file with more changed lines than this (a lockfile, generated code) is drawn only when asked for. */
export const LARGE_FILE_LINES = 1500;
/** About one diff line, for the space a file holds before its rows are drawn. */
export const ROW_PX = 20;

export interface FileStats {
  add: number;
  del: number;
}

/** Added and deleted lines per file, by `fileKey`. */
export type Stats = Map<string, FileStats>;
