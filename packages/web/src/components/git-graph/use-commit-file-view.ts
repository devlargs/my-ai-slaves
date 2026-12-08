import type { CommitFile } from "@my-ai-slaves/shared";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { type FileData, parseDiff } from "react-diff-view";
import { filePath } from "@/components/diff-panel";
import { filePosition } from "@/components/git-graph/details.utils";
import { normalizePatchPaths } from "@/lib/patch-paths";

export interface CommitFileViewState {
  scroller: RefObject<HTMLDivElement | null>;
  /** The patch's files; null when it couldn't be read. */
  parsed: FileData[] | null;
  /** The open file's diff, when the patch has one. */
  file: FileData | undefined;
  index: number;
  prev: CommitFile | undefined;
  next: CommitFile | undefined;
}

/** The open file's parsed diff and its neighbours; scrolls back to the top when another file opens. */
export function useCommitFileView(files: CommitFile[], patch: string, path: string): CommitFileViewState {
  const scroller = useRef<HTMLDivElement>(null);
  const parsed = useMemo(() => {
    try {
      return parseDiff(normalizePatchPaths(patch), { nearbySequences: "zip" });
    } catch {
      return null;
    }
  }, [patch]);
  const file = parsed?.find((f) => filePath(f) === path);
  const { index, prev, next } = filePosition(files, path);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll back to the top when another file opens
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [path]);
  return { scroller, parsed, file, index, prev, next };
}
