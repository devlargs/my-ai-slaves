import type { DiffResponse } from "@my-ai-slaves/shared";
import { type Dispatch, type RefObject, type SetStateAction, useMemo, useRef, useState } from "react";
import type { FileData } from "react-diff-view";
import type { Stats } from "@/components/diff-panel/diff-panel.types";
import { filePath, parsePatch, statsOf } from "@/components/diff-panel/diff-panel.utils";
import type { FileView } from "@/components/git-graph/files";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";

export interface DiffPanelModel {
  data: DiffResponse | undefined;
  loading: boolean;
  error: string | null;
  reload: () => Promise<DiffResponse | undefined>;
  /** The patch's files; null when it couldn't be parsed. */
  files: FileData[] | null;
  stats: Stats;
  selected: string | null;
  setSelected: Dispatch<SetStateAction<string | null>>;
  view: FileView;
  setView: Dispatch<SetStateAction<FileView>>;
  scroller: RefObject<HTMLDivElement | null>;
  /** The files shown on the right: the selected one, or all. */
  visible: FileData[];
}

/** A task's diff: fetched, parsed into files, and which file and list view are picked. */
export function useDiffPanel(taskId: string, version: string | undefined): DiffPanelModel {
  const { data, loading, error, reload } = useApi<DiffResponse>(() => api.taskDiff(taskId), [taskId, version], `diff:${taskId}`);
  const files = useMemo(() => parsePatch(data?.patch), [data?.patch]);
  const stats = useMemo(() => statsOf(files), [files]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<FileView>("tree");
  const scroller = useRef<HTMLDivElement>(null);
  const visible = files?.filter((f) => !selected || filePath(f) === selected) ?? [];
  return { data, loading, error, reload, files, stats, selected, setSelected, view, setView, scroller, visible };
}
