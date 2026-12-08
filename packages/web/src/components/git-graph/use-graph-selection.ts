import type { CommitDetail, CompareResult, RepoGraph, WorkingChanges } from "@my-ai-slaves/shared";
import { type Dispatch, type RefObject, type SetStateAction, useEffect, useRef, useState } from "react";
import type { Pane, WipFileRef } from "@/components/git-graph/git-graph.types";
import { errorMessage, followWipFile } from "@/components/git-graph/git-graph.utils";
import { WIP } from "@/components/git-graph/layout";
import { api } from "@/lib/api";

export interface GraphSelection {
  selected: string | null;
  setSelected: Dispatch<SetStateAction<string | null>>;
  /** Narrow windows (below `lg`) show one of the three panes at a time, picked with the tabs under the toolbar. */
  pane: Pane;
  setPane: Dispatch<SetStateAction<Pane>>;
  detail: CommitDetail | null;
  detailError: string | null;
  openFile: string | null;
  setOpenFile: Dispatch<SetStateAction<string | null>>;
  wip: WorkingChanges | null;
  wipError: string | null;
  wipFile: WipFileRef | null;
  setWipFile: Dispatch<SetStateAction<WipFileRef | null>>;
  /** Reads the WIP files again after staging / unstaging. */
  bumpWip: () => void;
  wipBusy: boolean;
  setWipBusy: Dispatch<SetStateAction<boolean>>;
  wipActionError: string | null;
  setWipActionError: Dispatch<SetStateAction<string | null>>;
  compare: CompareResult | null;
  setCompare: Dispatch<SetStateAction<CompareResult | null>>;
  compareFile: string | null;
  setCompareFile: Dispatch<SetStateAction<string | null>>;
  /** Every read commit's files and diff (a commit never changes). */
  details: RefObject<Map<string, CommitDetail>>;
  /** The repo's stash hashes, read by the details effect: picking a stash previews its diff right away (GitKraken's). */
  stashHashes: RefObject<Set<string>>;
}

/** The picked commit (or WIP row, or comparison) and what's read for it: its files, diffs and the open file. */
export function useGraphSelection(repoId: string, graph: RepoGraph | null): GraphSelection {
  const [selected, setSelected] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("graph");
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [wip, setWip] = useState<WorkingChanges | null>(null);
  const [wipError, setWipError] = useState<string | null>(null);
  const [wipFile, setWipFile] = useState<WipFileRef | null>(null);
  const [wipTick, setWipTick] = useState(0);
  const [wipBusy, setWipBusy] = useState(false);
  const [wipActionError, setWipActionError] = useState<string | null>(null);
  const [compare, setCompare] = useState<CompareResult | null>(null);
  const [compareFile, setCompareFile] = useState<string | null>(null);
  const details = useRef(new Map<string, CommitDetail>());
  const stashHashes = useRef(new Set<string>());

  // The WIP row's files and diffs: read again whenever the graph is (they change all the time).
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload whenever the graph is reloaded
  useEffect(() => {
    if (selected !== WIP) {
      setWip(null);
      setWipFile(null);
      setWipActionError(null);
      return;
    }
    setWipError(null);
    let live = true;
    api.getWorkingChanges(repoId).then(
      (w) => {
        if (!live) return;
        setWip(w);
        setWipFile((f) => followWipFile(f, w));
      },
      (e: unknown) => live && setWipError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [selected, repoId, graph, wipTick]);

  // The selected commit's files and diff (kept per commit: a commit never changes).
  useEffect(() => {
    setOpenFile(null);
    setDetailError(null);
    if (!selected || selected === WIP) return setDetail(null);
    const preview = (d: CommitDetail) => {
      const firstFile = d.files[0];
      if (stashHashes.current.has(selected) && firstFile) setOpenFile(firstFile.path);
    };
    const cached = details.current.get(selected);
    setDetail(cached ?? null);
    if (cached) return preview(cached);
    let live = true;
    api.getCommit(repoId, selected).then(
      (d) => {
        details.current.set(selected, d);
        if (!live) return;
        setDetail(d);
        preview(d);
      },
      (e: unknown) => live && setDetailError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [selected, repoId]);

  return {
    selected,
    setSelected,
    pane,
    setPane,
    detail,
    detailError,
    openFile,
    setOpenFile,
    wip,
    wipError,
    wipFile,
    setWipFile,
    bumpWip: () => setWipTick((t) => t + 1),
    wipBusy,
    setWipBusy,
    wipActionError,
    setWipActionError,
    compare,
    setCompare,
    compareFile,
    setCompareFile,
    details,
    stashHashes,
  };
}
