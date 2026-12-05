import type {
  CommitDetail,
  CommitFile,
  CompareResult,
  GitCommitRequest,
  GitRefAction,
  PullMode,
  RepoGraph,
  Settings,
  StashEntry,
  WorkingChanges,
  PullRequestSummary,
  RepoPullRequests,
} from "@my-ai-slaves/shared";
import { GitBranchIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { ws } from "@/lib/store";
import { onWindowActive } from "@/lib/window-active";
import { cn, formatTime, storageSet } from "@/lib/utils";
import { type WipSection, WipPanel, CommitPanel, CommitFileView, ComparePanel } from "./details";
import { autoGraphWidth } from "./columns";
import { LocalExistsBar } from "./local-exists-bar";
import { GraphHeader, useColumnWidths } from "./header";
import { dateDividers } from "./date-groups";
import { PAGE, ROW, DOT, OVERSCAN, layout, x, WIP, wipCommit, edgePath } from "./layout";
import { type ActionSpec, ActionDialog, RefMenu } from "./menu";
import { RebaseDialog } from "./rebase-dialog";
import { CommitAvatar, RefCell, BranchNameInput, StashMark, WipMessage } from "./rows";
import { BranchSidebar, PullMenu, StashMenu } from "./sidebar";
import { GraphToasts, useGraphToasts } from "./toasts";
import { PULL_KEY, storedPullMode, type GitAction, GitToolbar } from "./toolbar";
import {
  groupRefs,
  stashCommit,
  stashRowLabel,
  withStashes,
  type MenuTarget,
  type GraphView,
  viewKey,
  storedView,
  refCommits,
  visibleCommits,
  workingLabel,
  outcomeLabel,
} from "./view-state";
import { Linkified } from "@/components/linkified";
import { openTaskInQueue } from "@/lib/open-task";
import { composeCommitsTask } from "./compose-commits";

const WIP_SECTIONS: WipSection[] = ["conflicted", "staged", "unstaged"];
const WIP_LABEL: Record<WipSection, string> = { conflicted: "Conflicted", unstaged: "Unstaged", staged: "Staged" };

type Pane = "branches" | "graph" | "details";
const PANES: [Pane, string][] = [
  ["branches", "Branches"],
  ["graph", "Graph"],
  ["details", "Details"],
];
/** A pane's wrapper: invisible in a wide window (`contents`); in a narrow one it fills the dialog, and so does the pane. */
const PANE = "max-lg:flex max-lg:min-h-0 max-lg:flex-1 max-lg:[&>*]:w-full! max-lg:[&>*]:flex-1 lg:contents";

/**
 * GitKraken-style view of a repo: branches, the commit graph, and each commit's files and diffs. The
 * toolbar (Undo / Redo / Pull / Branch) is the only thing here that changes the repo, on a click.
 */
export function GitGraphDialog({
  repoId,
  repoName,
  open,
  onOpenChange,
}: {
  repoId: string;
  repoName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: settings } = useApi<Settings>(() => api.getSettings(), [], "settings");
  const avatars = settings?.commitAvatars ?? false;
  const [limit, setLimit] = useState(PAGE);
  const [graph, setGraph] = useState<RepoGraph | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // Narrow windows (below `lg`) show one of the three panes at a time, picked with the tabs under the toolbar.
  const [pane, setPane] = useState<Pane>("graph");
  const paneClass = (p: Pane) => cn(PANE, pane !== p && "max-lg:hidden");
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [wip, setWip] = useState<WorkingChanges | null>(null);
  const [wipError, setWipError] = useState<string | null>(null);
  const [wipFile, setWipFile] = useState<{ section: WipSection; path: string } | null>(null);
  /** Bumped to read the WIP files again after staging / unstaging. */
  const [wipTick, setWipTick] = useState(0);
  const [wipBusy, setWipBusy] = useState(false);
  const [wipActionError, setWipActionError] = useState<string | null>(null);
  const details = useRef(new Map<string, CommitDetail>());
  // The repo's stash hashes, read by the details effect: picking a stash previews its diff right away (GitKraken's).
  const stashHashes = useRef(new Set<string>());
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  const [acting, setActing] = useState<GitAction | null>(null);
  /** What the overlay over the panes says while an action runs and the graph is read again; null = no overlay. */
  const [working, setWorking] = useState<string | null>(null);
  /** The top-right alerts: one per action that ran, green when it worked, red (with git's message) when it didn't. */
  const { toasts, notify, dismiss: dismissToast, clear: clearToasts } = useGraphToasts();
  const failed = (action: Parameters<typeof outcomeLabel>[0], e: unknown) =>
    notify(false, outcomeLabel(action, false), e instanceof Error ? e.message : String(e));
  /** Why a double-clicked branch couldn't be checked out. */
  const [checkoutAlert, setCheckoutAlert] = useState<{ ref: string; message: string } | null>(null);
  /** A double-clicked remote branch whose same-named local branch is elsewhere: GitKraken's "A local 'x' already exists" bar. */
  const [localExists, setLocalExists] = useState<{ ref: string; name: string } | null>(null);
  const [pullMode, setPullMode] = useState<PullMode>(storedPullMode);
  /** The inline branch-name field: at the checked-out commit (Branch button) or a right-clicked one. */
  const [naming, setNaming] = useState<{ at: string | null } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; target: MenuTarget } | null>(null);
  const [stashMenu, setStashMenu] = useState<{ x: number; y: number; stash: StashEntry } | null>(null);
  const [pullMenu, setPullMenu] = useState<{ x: number; y: number; pr: PullRequestSummary } | null>(null);
  /** The sidebar's Pull Requests: read when the graph opens and on its refresh button (never polled). */
  const [pulls, setPulls] = useState<RepoPullRequests | null>(null);
  const [pullsLoading, setPullsLoading] = useState(false);
  const pullsFor = useRef(repoId);
  const [ask, setAsk] = useState<ActionSpec | null>(null);
  const [rebaseOnto, setRebaseOnto] = useState<string | null>(null);
  const [view, setViewState] = useState<GraphView>(() => storedView(repoId));
  const [compare, setCompare] = useState<CompareResult | null>(null);
  const [compareFile, setCompareFile] = useState<string | null>(null);
  useEffect(() => setViewState(storedView(repoId)), [repoId]);
  const setView = (next: GraphView) => {
    setViewState(next);
    storageSet(viewKey(repoId), JSON.stringify(next));
  };

  /** Bumped by every read: only the latest one's answer is shown (a refresh from outside can overlap an action's). */
  const loadSeq = useRef(0);
  const load = async (n: number): Promise<RepoGraph | null> => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const g = await api.getRepoGraph(repoId, n);
      if (seq !== loadSeq.current) return g;
      setGraph(g);
      return g;
    } catch (e) {
      if (seq === loadSeq.current) setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };
  // What a refresh from outside reads with (the effect below keeps one listener while the graph is open).
  const latest = useRef({ load, limit, busy: false });
  latest.current = { load, limit, busy: working !== null };

  // Changes made outside the app (git in a terminal, an editor, a task's agent) show on their own: the server
  // watches the repo's git folder while the graph is open, and the graph is read again when the window comes
  // back to the front (that also catches edited files, and SSH repos, which aren't watched). An action running
  // here reads it again when it's done.
  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      const { load: read, limit: n, busy } = latest.current;
      if (!busy) void read(n);
    };
    const stopWatching = ws.subscribeRepoGit(repoId);
    const stopListening = ws.addListener((msg) => {
      if (msg.type === "repo.changed" && msg.repoId === repoId) refresh();
    });
    const stopFocus = onWindowActive((active) => active && refresh());
    return () => {
      stopWatching();
      stopListening();
      stopFocus();
    };
  }, [open, repoId]);

  const loadPulls = async () => {
    const id = repoId;
    pullsFor.current = id;
    setPullsLoading(true);
    try {
      const res = await api.getRepoPulls(id);
      if (pullsFor.current === id) setPulls(res);
    } catch (e) {
      if (pullsFor.current === id) setPulls({ slug: null, pulls: [], error: e instanceof Error ? e.message : String(e) });
    } finally {
      if (pullsFor.current === id) setPullsLoading(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: read once per open repo
  useEffect(() => {
    setPulls(null);
    if (open) void loadPulls();
  }, [open, repoId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when opened or when more commits are asked for
  useEffect(() => {
    if (open) void load(limit);
  }, [open, limit, repoId]);

  useEffect(() => {
    if (!open) {
      setGraph(null);
      setSelected(null);
      setLimit(PAGE);
      setScrollTop(0);
      setNaming(null);
      setMenu(null);
      setStashMenu(null);
      setPullMenu(null);
      setCompare(null);
      setCompareFile(null);
      clearToasts();
      details.current.clear();
    }
  }, [open, clearToasts]);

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
        // An open diff follows its file when it's staged / unstaged, and closes when the file is gone.
        setWipFile((f) => {
          if (!f || w[f.section].some((x) => x.path === f.path)) return f;
          const other = WIP_SECTIONS.find((s) => w[s].some((x) => x.path === f.path));
          return other ? { section: other, path: f.path } : null;
        });
      },
      (e: unknown) => live && setWipError(e instanceof Error ? e.message : String(e)),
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
      (e: unknown) => live && setDetailError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [selected, repoId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-observe only when the scrolled element is swapped
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewport(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [graph !== null, openFile === null, wipFile === null, compareFile === null]);

  const { rows, width } = useMemo(() => {
    if (!graph) return layout([]);
    // Stashes are drawn where they were made, a dotted line down to their commit.
    const commits = withStashes(visibleCommits(graph, view), graph.stashes, view.hiddenStashes);
    const pinned = view.pinned ? (refCommits(graph).get(view.pinned) ?? null) : null;
    const dotted = new Set(graph.stashes.map((st) => st.hash));
    if (!graph.wip) return layout(commits, pinned, dotted);
    // The WIP row hangs off the checked-out commit (when that's shown).
    const head =
      graph.commits.find((c) => c.refs.some((ref) => ref === "HEAD" || ref.startsWith("HEAD -> ")))?.hash ??
      graph.local.find((b) => b.current)?.commit ??
      null;
    if (head && !commits.some((c) => c.hash === head)) return layout(commits, pinned, dotted);
    return layout([wipCommit(head), ...commits], pinned, dotted);
  }, [graph, view]);
  const stashByHash = useMemo(() => new Map((graph?.stashes ?? []).map((st) => [st.hash, st])), [graph]);
  stashHashes.current = new Set(stashByHash.keys());
  const [cols, resizeColumn] = useColumnWidths();
  const graphWidth = cols.graph ?? autoGraphWidth(width);
  const index = useMemo(() => new Map(rows.map((r, i) => [r.commit.hash, i])), [rows]);
  // GitKraken's date dividers: a line and a "yesterday" / "2 days ago" label where the date bucket changes.
  const dividers = useMemo(() => dateDividers(rows.map((r) => (r.commit.hash === WIP ? null : r.commit.date))), [rows]);
  const loaded = useMemo(() => new Set(index.keys()), [index]);
  const remoteRefs = useMemo(() => new Map((graph?.remote ?? []).map((r) => [r.ref, r])), [graph]);
  const selectedStash = selected ? stashByHash.get(selected) : undefined;
  const current = selected ? (rows[index.get(selected) ?? -1]?.commit ?? (selectedStash && stashCommit(selectedStash))) : undefined;

  const first = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + viewport) / ROW) + OVERSCAN);

  // The checked-out commit's row: where a new branch starts.
  const headRow = Math.max(0, rows.findIndex((r) => r.commit.refs.some((ref) => ref === "HEAD" || ref.startsWith("HEAD -> "))));

  const currentBranch = graph?.local.find((b) => b.current) ?? null;

  const act = async (action: GitAction, name?: string) => {
    if (action === "branch" && name === undefined) {
      startNaming(null);
      return;
    }
    setActing(action);
    setWorking(workingLabel(action));
    setError(null);
    try {
      if (action === "undo") await api.gitUndo(repoId);
      else if (action === "redo") await api.gitRedo(repoId);
      else if (action === "pull") await api.gitPull(repoId, pullMode);
      else if (action === "push") {
        if (currentBranch) await api.gitRefAction(repoId, { op: "push", branch: currentBranch.name });
      } else if (action === "stash") await api.gitRefAction(repoId, { op: "stash-save" });
      else if (action === "pop") {
        const top = graph?.stashes[0];
        if (top) await api.gitRefAction(repoId, { op: "stash-apply", index: top.index, stash: top.hash, pop: true });
      } else await api.gitBranch(repoId, name!);
      setNaming(null);
      notify(true, outcomeLabel(action === "push" && currentBranch ? { op: "push", branch: currentBranch.name } : action, true));
    } catch (e) {
      failed(action, e);
    } finally {
      setActing(null);
      await load(limit);
      setWorking(null);
    }
  };

  /** The inline branch name field, on the checked-out commit (at = null) or another one. */
  const startNaming = (at: string | null) => {
    setOpenFile(null);
    setWipFile(null);
    setCompareFile(null);
    setNaming({ at });
    const row = at ? (index.get(at) ?? headRow) : headRow;
    requestAnimationFrame(() => {
      const el = scroller.current;
      if (el && (row * ROW < el.scrollTop || (row + 1) * ROW > el.scrollTop + el.clientHeight)) el.scrollTop = Math.max(0, row * ROW - el.clientHeight / 2);
    });
  };
  const namingRow = naming ? (naming.at ? (index.get(naming.at) ?? headRow) : headRow) : headRow;

  /**
   * A right-click menu action. Its outcome shows as an alert in the top-right corner; a dialog that asked for it
   * also gets the error back to show (`fromDialog`). `quiet` leaves a failure to the caller (double-click checkout).
   */
  const runRef = async (action: GitRefAction, fromDialog = false, quiet = false) => {
    setActing("ref");
    setWorking(workingLabel(action));
    setError(null);
    try {
      const result = await api.gitRefAction(repoId, action);
      if (action.op === "create-branch") setNaming(null);
      if (result.conflicts) {
        notify(false, "Merge stopped on conflicts", "Resolve the conflicted files, then Commit and Merge, or Abort Merge.");
      } else notify(true, outcomeLabel(action, true));
    } catch (e) {
      if (!quiet) failed(action, e);
      if (fromDialog) throw e;
    } finally {
      setActing(null);
      details.current.clear();
      const g = await load(limit);
      // A merge that stopped on conflicts: open the WIP panel, where they're resolved (or the merge aborted).
      if (action.op === "merge" && g?.wip?.merging) {
        setCompare(null);
        setCompareFile(null);
        setOpenFile(null);
        setSelected(WIP);
      }
      setWorking(null);
    }
  };

  /**
   * Double click on a branch (label or sidebar row): check it out. A refusal shows as an alert. A remote branch
   * whose same-named local branch is at another commit and not just behind it (that one is fast-forwarded) asks
   * first, in the bar above the graph: a new branch here, or the local one reset to it.
   */
  const checkout = async (ref: string, choice?: { reset?: boolean; as?: string }) => {
    if (acting !== null || !graph || ref === graph.head) return;
    const remote = graph.remote.find((r) => r.ref === ref);
    const local = remote && graph.local.find((b) => b.name === remote.name);
    if (!choice && remote && local && local.commit !== remote.commit && !(local.upstream === ref && local.ahead === 0)) {
      setLocalExists({ ref, name: local.name });
      return;
    }
    setLocalExists(null);
    try {
      await runRef({ op: "checkout", ref, ...choice }, true, true);
    } catch (e) {
      setCheckoutAlert({ ref, message: e instanceof Error ? e.message : String(e) });
    }
  };

  const openMenu = (e: React.MouseEvent, target: MenuTarget) => {
    e.preventDefault();
    e.stopPropagation();
    if (acting !== null) return;
    setMenu({ x: e.clientX, y: e.clientY, target });
  };

  const openStashMenu = (e: React.MouseEvent, stash: StashEntry) => {
    e.preventDefault();
    e.stopPropagation();
    if (acting !== null) return;
    setStashMenu({ x: e.clientX, y: e.clientY, stash });
  };

  const openPullMenu = (e: React.MouseEvent, pr: PullRequestSummary) => {
    e.preventDefault();
    e.stopPropagation();
    setPullMenu({ x: e.clientX, y: e.clientY, pr });
  };

  const compareWith = async (commit: string) => {
    setError(null);
    try {
      const result = await api.compareCommit(repoId, commit);
      setSelected(null);
      setOpenFile(null);
      setWipFile(null);
      setCompare(result);
      setCompareFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  /** Stage / unstage files (null = all), then read the WIP files again. */
  const stageFiles = async (stage: boolean, files: CommitFile[] | null) => {
    setWipBusy(true);
    setWipActionError(null);
    try {
      // Unstaging a rename takes both sides of it out of the index.
      const paths = files && [...new Set(files.flatMap((f) => (stage || !f.oldPath ? [f.path] : [f.path, f.oldPath])))];
      if (stage) await api.gitStage(repoId, paths);
      else await api.gitUnstage(repoId, paths);
    } catch (e) {
      setWipActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setWipBusy(false);
      setWipTick((t) => t + 1);
    }
  };

  const commitStaged = async (input: GitCommitRequest): Promise<boolean> => {
    setWipBusy(true);
    setWorking(workingLabel("commit"));
    setWipActionError(null);
    try {
      await api.gitCommit(repoId, input);
      notify(true, outcomeLabel("commit", true));
    } catch (e) {
      setWipActionError(e instanceof Error ? e.message : String(e));
      failed("commit", e);
      setWipBusy(false);
      setWorking(null);
      return false;
    }
    setWipBusy(false);
    setWipFile(null);
    const g = await load(limit);
    setWorking(null);
    // Nothing left to commit: show the new commit, as GitKraken does.
    if (g && !g.wip) {
      const head = g.commits.find((c) => c.refs.some((ref) => ref === "HEAD" || ref.startsWith("HEAD -> ")));
      setSelected(head?.hash ?? null);
    }
    return true;
  };

  /** Abort Merge: back to how the repo was before the merge. */
  // The AI does the committing in a task of its own (its message is all it's told); the graph closes and the Queue opens it.
  const composeCommits = async () => {
    setWipActionError(null);
    try {
      const task = await api.createTask(composeCommitsTask(repoId));
      onOpenChange(false);
      openTaskInQueue(task.id);
    } catch (e) {
      setWipActionError(e instanceof Error ? e.message : String(e));
    }
  };

  const abortMerge = async () => {
    setWipBusy(true);
    setWorking(workingLabel({ op: "merge-abort" }));
    setWipActionError(null);
    try {
      await api.gitRefAction(repoId, { op: "merge-abort" });
      setWipFile(null);
      notify(true, outcomeLabel({ op: "merge-abort" }, true));
    } catch (e) {
      setWipActionError(e instanceof Error ? e.message : String(e));
      failed({ op: "merge-abort" }, e);
    } finally {
      setWipBusy(false);
      await load(limit);
      setWorking(null);
    }
  };

  const jump = (hash: string) => {
    const i = index.get(hash);
    // A stash whose commit isn't drawn (not loaded, or hidden) has no row: still show its details, with nothing to scroll to.
    if (i === undefined && !stashByHash.has(hash)) return;
    setSelected(hash);
    setOpenFile(null);
    setWipFile(null);
    setCompare(null);
    setCompareFile(null);
    if (i === undefined) return;
    // The graph may be remounting (coming back from a file): scroll once it's there.
    requestAnimationFrame(() => {
      const el = scroller.current;
      if (el && (i * ROW < el.scrollTop || (i + 1) * ROW > el.scrollTop + el.clientHeight)) {
        el.scrollTop = Math.max(0, i * ROW - el.clientHeight / 2);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[calc(100vh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none gap-3 p-4"
        onEscapeKeyDown={(e) => {
          // Escape in the branch name field cancels it, not the whole view.
          if (naming) {
            e.preventDefault();
            setNaming(null);
          }
          if (localExists) {
            e.preventDefault();
            setLocalExists(null);
          }
        }}
      >
        {/* Three columns: the toolbar sits dead centre whatever the sides hold. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 pr-8 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex min-w-0 items-center gap-2">
            <DialogTitle className="shrink-0">{repoName}</DialogTitle>
            {graph?.head && (
              <Badge variant="signal" className="min-w-0 gap-1 font-mono" title={graph.head}>
                <GitBranchIcon className="size-3 shrink-0" />
                <span className="truncate">{graph.head.length === 40 ? graph.head.slice(0, 10) : graph.head}</span>
              </Badge>
            )}
            <DialogDescription className="shrink-0 text-xs whitespace-nowrap max-lg:sr-only">
              {graph ? `${graph.commits.length}${graph.more ? "+" : ""} commits · all branches` : "Commit graph"}
            </DialogDescription>
          </div>
          <div data-hscroll className="scroll-quiet max-lg:col-span-2 max-lg:row-start-2 max-lg:-mr-8 max-lg:overflow-x-auto">
            <GitToolbar
              history={graph?.history ?? null}
              current={currentBranch}
              hasChanges={!!graph?.wip}
              topStash={graph?.stashes[0]}
              acting={acting}
              pullMode={pullMode}
              onPullMode={(mode) => {
                setPullMode(mode);
                storageSet(PULL_KEY, mode);
              }}
              onAction={(a) => void act(a)}
              githubSlug={pulls?.slug ?? null}
            />
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="justify-self-end max-lg:col-start-2 max-lg:row-start-1"
            disabled={loading}
            onClick={() => {
              details.current.clear();
              void load(limit);
              void loadPulls();
            }}
          >
            {loading ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Refresh
          </Button>
        </div>
        {error && <p className="rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger-ink">{error}</p>}
        {!graph && loading && (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2Icon className="size-5 animate-spin" />
          </div>
        )}
        {graph && rows.length === 0 && (
          <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">No commits yet.</p>
        )}
        {graph && rows.length > 0 && (
          <div className="relative flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
            {working && (
              <div
                role="status"
                aria-live="polite"
                className="absolute inset-0 z-20 flex cursor-progress items-center justify-center rounded-md bg-surface/70"
              >
                <span className="flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border border-rule bg-surface px-3.5 py-2 text-sm text-ink shadow-[0_4px_16px_oklch(0%_0_0/0.12)]">
                  <Loader2Icon className="size-4 shrink-0 animate-spin text-muted-foreground" />
                  <span className="truncate">{working}</span>
                </span>
              </div>
            )}
            <div role="tablist" aria-label="Pane" className="flex shrink-0 rounded-full border border-rule bg-paper-2 p-0.5 lg:hidden">
              {PANES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={pane === value}
                  onClick={() => setPane(value)}
                  className={cn(
                    "h-7 flex-1 cursor-pointer rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                    pane === value ? "bg-surface text-ink shadow-[0_1px_2px_oklch(0%_0_0/0.08)]" : "text-muted-foreground hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className={paneClass("branches")}>
            <BranchSidebar
              graph={graph}
              loaded={loaded}
              selected={selected}
              view={view}
              onPick={(hash) => {
                jump(hash);
                setPane("graph");
              }}
              onMenu={openMenu}
              onCheckout={(ref) => void checkout(ref)}
              onPickStash={(stash) => {
                jump(stash.hash);
                // Picked again after going back to the graph: the details effect won't rerun, so open the preview here.
                const again = selected === stash.hash ? details.current.get(stash.hash)?.files[0] : undefined;
                if (again) setOpenFile(again.path);
                // Its diff opens in the graph's place (or, with no files, its details show there).
                setPane("graph");
              }}
              onStashMenu={openStashMenu}
              onShowAll={() => setView({ ...view, hidden: [], solo: [] })}
              onShowStashes={() => setView({ ...view, hiddenStashes: [] })}
              pulls={pulls}
              pullsLoading={pullsLoading}
              onRefreshPulls={() => void loadPulls()}
              onPullMenu={openPullMenu}
            />
            </div>
            <div className={paneClass("graph")}>
            {compare && compareFile ? (
              <CommitFileView
                files={compare.files}
                patch={compare.patch}
                truncated={compare.truncated}
                path={compareFile}
                label={`${compare.hash.slice(0, 7)} ↔ working directory`}
                onBack={() => setCompareFile(null)}
                onOpen={setCompareFile}
              />
            ) : selected === WIP && wipFile && wip ? (
              <CommitFileView
                files={wip[wipFile.section]}
                patch={wipFile.section === "staged" ? wip.stagedPatch : wipFile.section === "unstaged" ? wip.unstagedPatch : wip.conflictedPatch}
                truncated={wip.truncated}
                path={wipFile.path}
                label={WIP_LABEL[wipFile.section]}
                action={{
                  label: wipFile.section === "staged" ? "Unstage File" : wipFile.section === "unstaged" ? "Stage File" : "Mark Resolved",
                  disabled: wipBusy,
                  onClick: (f) => void stageFiles(wipFile.section !== "staged", [f]),
                }}
                onBack={() => jump(WIP)}
                onOpen={(path) => setWipFile({ section: wipFile.section, path })}
              />
            ) : openFile && detail ? (
              <CommitFileView files={detail.files} patch={detail.patch} truncated={detail.truncated} path={openFile} onBack={() => jump(detail.hash)} onOpen={setOpenFile} />
            ) : (
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-rule bg-surface">
                {localExists && (
                  <LocalExistsBar
                    key={localExists.ref}
                    name={localExists.name}
                    busy={acting !== null}
                    onCreate={(as) => void checkout(localExists.ref, { as })}
                    onReset={() => void checkout(localExists.ref, { reset: true })}
                    onCancel={() => setLocalExists(null)}
                  />
                )}
                <GraphHeader widths={cols} graphWidth={graphWidth} onResize={resizeColumn} />
                <div
                  ref={scroller}
                  className="min-h-0 flex-1 overflow-y-auto"
                  onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
                >
                  <div className="relative" style={{ height: rows.length * ROW + (graph.more ? 44 : 0) }}>
                    {rows.slice(first, last).map((row, n) => {
                      const i = first + n;
                      const c = row.commit;
                      const isSelected = c.hash === selected;
                      const isWip = c.hash === WIP;
                      const stash = stashByHash.get(c.hash);
                      const groups = c.refs.length ? groupRefs(c.refs, remoteRefs) : [];
                      const isHead = groups.some((g) => g.head);
                      const divider = dividers[i];
                      return (
                        <button
                          key={c.hash}
                          type="button"
                          onClick={() => {
                            setCompare(null);
                            setSelected(isSelected ? null : c.hash);
                            // A stash opens its diff where the graph was; a commit shows its details.
                            if (!isSelected) setPane(stash ? "graph" : "details");
                          }}
                          onContextMenu={
                            isWip ? undefined : stash ? (e) => openStashMenu(e, stash) : (e) => openMenu(e, { commit: c.hash, local: null, remotes: [] })
                          }
                          className={cn(
                            "absolute inset-x-0 flex cursor-pointer items-center text-left text-xs hover:bg-paper-2",
                            // The checked-out commit: a coral edge and a faint coral wash across the row.
                            isHead && "bg-signal/5 shadow-[inset_3px_0_0_var(--color-signal)]",
                            isSelected && "bg-signal-soft hover:bg-signal-soft",
                          )}
                          style={{ top: i * ROW, height: ROW }}
                        >
                          {divider && (
                            <>
                              {i > 0 && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-rule" />}
                              <span className="pointer-events-none absolute top-0 right-1 z-[1] rounded-b bg-paper-2 px-1.5 text-[10px] leading-[14px] text-muted-foreground">
                                {divider}
                              </span>
                            </>
                          )}
                          <span className="flex shrink-0 items-center overflow-hidden pl-2 max-lg:max-w-24" style={{ width: cols.ref }}>
                            <RefCell
                              groups={groups}
                              color={row.color}
                              onMenu={(e, g) =>
                                openMenu(e, {
                                  commit: c.hash,
                                  local: g.local ? g.name : null,
                                  remotes: g.remotes.map((r) => `${r}/${g.name}`),
                                })
                              }
                              onCheckout={(g) => {
                                const ref = g.local ? g.name : g.remotes[0] ? `${g.remotes[0]}/${g.name}` : null;
                                if (ref) void checkout(ref);
                              }}
                            />
                          </span>
                          <svg
                            width={graphWidth}
                            height={ROW}
                            className="shrink-0 overflow-hidden"
                            viewBox={`0 0 ${graphWidth} ${ROW}`}
                            aria-hidden
                          >
                            {groups.length > 0 && (
                              <path d={`M0 ${ROW / 2}H${x(row.lane) - DOT}`} stroke={row.color} strokeOpacity={0.7} strokeWidth={1} />
                            )}
                            {row.edges.map((e, k) => (
                              <path
                                // biome-ignore lint/suspicious/noArrayIndexKey: a row's edges are rebuilt together and never reorder
                                key={k}
                                d={edgePath(e)}
                                stroke={e.color}
                                strokeWidth={2}
                                strokeDasharray={e.dashed ? "2 3" : undefined}
                                fill="none"
                              />
                            ))}
                            {isWip ? (
                              <circle
                                cx={x(row.lane)}
                                cy={ROW / 2}
                                r={DOT - 2}
                                fill="var(--color-surface)"
                                stroke={row.color}
                                strokeWidth={2}
                                strokeDasharray="3 2"
                              />
                            ) : stash ? (
                              <StashMark cx={x(row.lane)} color={row.color} />
                            ) : (
                              <CommitAvatar commit={c} cx={x(row.lane)} color={row.color} avatars={avatars} head={isHead} />
                            )}
                          </svg>
                          {isWip && graph.wip ? (
                            <WipMessage summary={graph.wip} />
                          ) : stash ? (
                            <span className="min-w-0 flex-1 truncate px-2 text-ink" title={`stash@{${stash.index}}: ${stash.message}`}>
                              {stashRowLabel(stash)}
                            </span>
                          ) : (
                            <span className={cn("min-w-0 flex-1 truncate px-2", c.parents.length > 1 ? "text-muted-foreground" : "text-ink", isHead && "font-semibold")}>
                              {c.subject}
                            </span>
                          )}
                          <span className="hidden shrink-0 truncate px-2 text-muted-foreground xl:block" style={{ width: cols.author }}>
                            {c.author}
                          </span>
                          <span
                            className="shrink-0 truncate px-2 text-muted-foreground max-lg:hidden"
                            style={{ width: cols.date }}
                            title={isWip ? undefined : new Date(c.date).toLocaleString()}
                          >
                            {isWip ? "" : formatTime(c.date)}
                          </span>
                          <span
                            className="hidden shrink-0 truncate px-2 font-mono text-[11px] text-muted-foreground 2xl:block"
                            style={{ width: cols.hash }}
                          >
                            {isWip ? "" : c.hash.slice(0, 7)}
                          </span>
                        </button>
                      );
                    })}
                    {naming && (
                      <div
                        className="absolute left-0 z-10 flex items-center bg-surface px-2"
                        style={{ top: namingRow * ROW, height: ROW, width: cols.ref }}
                      >
                        <BranchNameInput
                          busy={acting === "branch" || acting === "ref"}
                          onSubmit={(n) =>
                            void (naming.at ? runRef({ op: "create-branch", name: n, commit: naming.at }) : act("branch", n))
                          }
                          onCancel={() => setNaming(null)}
                        />
                      </div>
                    )}
                    {graph.more && (
                      <div className="absolute inset-x-0 flex justify-center" style={{ top: rows.length * ROW + 8 }}>
                        <Button size="sm" variant="outline" disabled={loading} onClick={() => setLimit((n) => n + PAGE)}>
                          {loading && <Loader2Icon className="animate-spin" />} Load older commits
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            </div>
            <div className={paneClass("details")}>
            {!current && !compare && (
              <p className="flex items-center justify-center p-6 text-center text-[13px] text-muted-foreground lg:hidden">
                Pick a commit in the graph to see what it changed.
              </p>
            )}
            {compare && (
              <ComparePanel
                result={compare}
                openFile={compareFile}
                onOpenFile={(path) => {
                  setCompareFile(path);
                  setPane("graph");
                }}
                onClose={() => {
                  setCompare(null);
                  setCompareFile(null);
                }}
              />
            )}
            {!compare && current && selected === WIP && (
              <WipPanel
                repoId={repoId}
                headCommit={current.parents[0] ?? null}
                changes={wip}
                error={wipActionError ?? wipError}
                busy={wipBusy}
                openFile={wipFile}
                onOpenFile={(section, path) => {
                  setWipFile({ section, path });
                  setPane("graph");
                }}
                onStage={(files) => void stageFiles(true, files)}
                onUnstage={(files) => void stageFiles(false, files)}
                onCommit={commitStaged}
                onAbortMerge={() => void abortMerge()}
                onComposeCommits={composeCommits}
              />
            )}
            {!compare && current && selected !== WIP && (
              <CommitPanel
                commit={current}
                kind={selectedStash ? "Stash" : "Commit"}
                detail={detail}
                error={detailError}
                openFile={openFile}
                onOpenFile={(path) => {
                  setOpenFile(path);
                  setPane("graph");
                }}
                onJump={jump}
                avatars={avatars}
              />
            )}
            </div>
          </div>
        )}
        {graph && (
          <RefMenu
            menu={menu}
            graph={graph}
            view={view}
            onClose={() => setMenu(null)}
            onRun={runRef}
            onAsk={setAsk}
            onRebase={setRebaseOnto}
            onBranchHere={startNaming}
            onView={setView}
            onCompare={(c) => void compareWith(c)}
          />
        )}
        <StashMenu
          menu={stashMenu}
          onClose={() => setStashMenu(null)}
          onRun={runRef}
          onAsk={setAsk}
          onHide={(st) => {
            // Drop hashes of stashes that are gone (popped, dropped, re-messaged) while adding this one.
            const live = new Set(graph?.stashes.map((x) => x.hash));
            setView({ ...view, hiddenStashes: [...view.hiddenStashes.filter((h) => live.has(h)), st.hash] });
            if (selected === st.hash) setSelected(null);
          }}
        />
        <PullMenu
          menu={pullMenu}
          graph={graph}
          onClose={() => setPullMenu(null)}
          onCheckout={(ref) => void checkout(ref)}
          onPick={(hash) => {
            jump(hash);
            setPane("graph");
          }}
        />
        <ActionDialog spec={ask} onClose={() => setAsk(null)} />
        <GraphToasts toasts={toasts} onDismiss={dismissToast} />
        <Dialog open={checkoutAlert !== null} onOpenChange={(o) => !o && setCheckoutAlert(null)}>
          <DialogContent role="alertdialog">
            <DialogTitle>Can't check out {checkoutAlert?.ref}</DialogTitle>
            <DialogDescription className="scroll-quiet max-h-[50vh] overflow-y-auto break-words whitespace-pre-wrap">
              <Linkified text={checkoutAlert?.message} />
            </DialogDescription>
            <DialogFooter>
              <Button variant="signal" autoFocus onClick={() => setCheckoutAlert(null)}>
                OK
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <RebaseDialog
          repoId={repoId}
          onto={rebaseOnto}
          branch={graph?.local.find((b) => b.current)?.name ?? "HEAD"}
          onClose={() => setRebaseOnto(null)}
          onDone={(ok, message) => {
            if (!ok) {
              notify(false, outcomeLabel({ op: "interactive-rebase" }, false), message);
              return;
            }
            notify(true, outcomeLabel({ op: "interactive-rebase", ref: rebaseOnto ?? undefined }, true));
            setRebaseOnto(null);
            details.current.clear();
            setWorking("Reading the graph…");
            void load(limit).finally(() => setWorking(null));
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
