import type { GraphCommit, RemoteBranch, RepoGraph, StashEntry } from "@my-ai-slaves/shared";
import { type Dispatch, type RefObject, type SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { autoGraphWidth, type ColumnKey, type ColumnWidths } from "@/components/git-graph/columns";
import { dateDividers } from "@/components/git-graph/date-groups";
import type { GraphRow } from "@/components/git-graph/git-graph.types";
import { graphLayout, headRowIndex, scrollTopToShow, visibleRange } from "@/components/git-graph/git-graph.utils";
import { useColumnWidths } from "@/components/git-graph/header";
import { WIP } from "@/components/git-graph/layout";
import type { GraphSelection } from "@/components/git-graph/use-graph-selection";
import { stashCommit } from "@/components/git-graph/stashes";
import type { GraphView } from "@/components/git-graph/view-state";

export interface GraphRows {
  rows: GraphRow[];
  /** Row number of each drawn commit. */
  index: Map<string, number>;
  /** GitKraken's date dividers: a "yesterday" / "2 days ago" label where the date bucket changes. */
  dividers: (string | null)[];
  loaded: Set<string>;
  remoteRefs: Map<string, RemoteBranch>;
  stashByHash: Map<string, StashEntry>;
  selectedStash: StashEntry | undefined;
  /** The selected commit (or stash) to show in the details pane. */
  current: GraphCommit | undefined;
  /** The checked-out commit's row: where a new branch starts. */
  headRow: number;
  cols: ColumnWidths;
  resizeColumn: (key: ColumnKey, px: number | null, save: boolean) => void;
  graphWidth: number;
  scroller: RefObject<HTMLDivElement | null>;
  setScrollTop: Dispatch<SetStateAction<number>>;
  /** The rows to render (the list is drawn lazily). */
  first: number;
  last: number;
  /** Scrolls a row into view once the list is there (it may be remounting, coming back from a file). */
  scrollToRow: (row: number) => void;
}

/** The graph laid out into rows, its columns, and the lazily drawn window of rows that's scrolled into view. */
export function useGraphRows(graph: RepoGraph | null, view: GraphView, selection: GraphSelection): GraphRows {
  const { selected, openFile, wipFile, compareFile, stashHashes } = selection;
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-observe only when the scrolled element is swapped
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewport(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [graph !== null, openFile === null, wipFile === null, compareFile === null]);

  const { rows, width } = useMemo(() => graphLayout(graph, view), [graph, view]);
  const stashByHash = useMemo(() => new Map((graph?.stashes ?? []).map((st) => [st.hash, st])), [graph]);
  stashHashes.current = new Set(stashByHash.keys());
  const [cols, resizeColumn] = useColumnWidths();
  const graphWidth = cols.graph ?? autoGraphWidth(width);
  const index = useMemo(() => new Map(rows.map((r, i) => [r.commit.hash, i])), [rows]);
  const dividers = useMemo(() => dateDividers(rows.map((r) => (r.commit.hash === WIP ? null : r.commit.date))), [rows]);
  const loaded = useMemo(() => new Set(index.keys()), [index]);
  const remoteRefs = useMemo(() => new Map((graph?.remote ?? []).map((r) => [r.ref, r])), [graph]);
  const selectedStash = selected ? stashByHash.get(selected) : undefined;
  const current = selected ? (rows[index.get(selected) ?? -1]?.commit ?? (selectedStash && stashCommit(selectedStash))) : undefined;
  const { first, last } = visibleRange(scrollTop, viewport, rows.length);

  const scrollToRow = (row: number) => {
    requestAnimationFrame(() => {
      const el = scroller.current;
      if (!el) return;
      const top = scrollTopToShow(row, el.scrollTop, el.clientHeight);
      if (top !== null) el.scrollTop = top;
    });
  };

  return {
    rows,
    index,
    dividers,
    loaded,
    remoteRefs,
    stashByHash,
    selectedStash,
    current,
    headRow: headRowIndex(rows),
    cols,
    resizeColumn,
    graphWidth,
    scroller,
    setScrollTop,
    first,
    last,
    scrollToRow,
  };
}
