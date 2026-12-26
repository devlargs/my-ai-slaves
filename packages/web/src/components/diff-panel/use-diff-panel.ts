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
  /** Shows another of the task's recorded runs. */
  pickRun: (run: number) => void;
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
  // A pick lasts until the task changes: after a new run the diff opens on that one again.
  const [picked, setPicked] = useState<{ version: string | undefined; run: number } | null>(null);
  const run = picked?.version === version ? picked?.run : undefined;
  const { data, loading, error, reload } = useApi<DiffResponse>(() => api.taskDiff(taskId, run), [taskId, version, run], `diff:${taskId}:${run ?? ""}`);
  const files = useMemo(() => parsePatch(data?.patch), [data?.patch]);
  const stats = useMemo(() => statsOf(files), [files]);
  const [chosen, setSelected] = useState<string | null>(null);
  const selected = files?.some((f) => filePath(f) === chosen) ? chosen : null;
  const [view, setView] = useState<FileView>("tree");
  const scroller = useRef<HTMLDivElement>(null);
  const visible = files?.filter((f) => !selected || filePath(f) === selected) ?? [];
  const pickRun = (next: number) => {
    setPicked({ version, run: next });
    setSelected(null);
  };
  return { data, loading, error, reload, files, stats, pickRun, selected, setSelected, view, setView, scroller, visible };
}
