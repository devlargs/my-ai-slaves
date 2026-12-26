import type { DiffResponse, DiffRun } from "@my-ai-slaves/shared";
import { type FileData, parseDiff } from "react-diff-view";
import type { FileStats, Stats } from "@/components/diff-panel/diff-panel.types";
import { normalizePatchPaths } from "@/lib/patch-paths";

export function filePath(file: FileData): string {
  return file.type === "delete" ? file.oldPath : file.newPath;
}

export function fileStats(file: FileData): FileStats {
  let add = 0;
  let del = 0;
  for (const hunk of file.hunks) {
    for (const change of hunk.changes) {
      if (change.type === "insert") add++;
      else if (change.type === "delete") del++;
    }
  }
  return { add, del };
}

/** A file's identity in the list (a rename keeps both paths). */
export const fileKey = (file: FileData): string => `${file.oldPath}->${file.newPath}`;

/** How many diff lines a file has, over all its hunks. */
export const lineCount = (file: FileData): number => file.hunks.reduce((n, hunk) => n + hunk.changes.length, 0);

/** The file's header: both paths for a rename, else its path. */
export function fileTitle(file: FileData): string {
  return file.type === "rename" ? `${file.oldPath} → ${file.newPath}` : filePath(file);
}

/** A path split at its last slash: the folder part (with the slash, "" for none) and the file name. */
export function splitPath(path: string): { dir: string; name: string } {
  const slash = path.lastIndexOf("/");
  return { dir: path.slice(0, slash + 1), name: path.slice(slash + 1) };
}

/** The patch's files: none for an empty patch, null when it can't be parsed (shown raw instead). */
export function parsePatch(patch: string | undefined): FileData[] | null {
  if (!patch?.trim()) return [];
  try {
    return parseDiff(normalizePatchPaths(patch), { nearbySequences: "zip" });
  } catch {
    return null;
  }
}

/** Each file's added and deleted lines. */
export function statsOf(files: FileData[] | null): Stats {
  return new Map((files ?? []).map((f) => [fileKey(f), fileStats(f)]));
}

/** What the diff covers, beside its branch icon. */
export function diffRangeText(data: Pick<DiffResponse, "ref" | "from" | "startedOn" | "runs">): string {
  if (data.runs) return `${data.ref} · changes from this prompt`;
  return data.startedOn
    ? `${data.ref} · changes since ${data.from.slice(0, 7)}${data.startedOn.ref !== data.ref ? ` (started on ${data.startedOn.ref})` : ""}`
    : `${data.ref} ← ${data.from.slice(0, 7)}`;
}

/** The picker's label per recorded run: its prompt's number and text, and which run of it when it ran more than once. */
export function runLabels(runs: readonly DiffRun[]): string[] {
  const same = (a: DiffRun, b: DiffRun) => a.prompt === b.prompt && a.text === b.text;
  return runs.map((run, i) => {
    const total = runs.filter((r) => same(r, run)).length;
    const nth = runs.slice(0, i + 1).filter((r) => same(r, run)).length;
    return `${run.prompt + 1}. ${run.text || "Attached files"}${total > 1 ? ` (run ${nth})` : ""}${run.empty ? " · no changes" : ""}`;
  });
}

/** Toggles a folder in the set of closed ones (a new set). */
export function toggleClosed(closed: ReadonlySet<string>, path: string): Set<string> {
  const next = new Set(closed);
  if (!next.delete(path)) next.add(path);
  return next;
}
