import type { DiffResponse, TaskView } from "@my-ai-slaves/shared";
import { CheckCheckIcon, FileIcon, GitBranchIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { memo, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Diff, type FileData, Hunk, parseDiff } from "react-diff-view";
import { ConfirmButton } from "@/components/confirm-dialog";
import { type FileView, ViewToggle } from "@/components/git-graph/files";
import { FolderRow } from "@/components/git-graph/sidebar";
import { buildTree, compactTree, type TreeNode } from "@/components/git-graph/view-state";
import { Button } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { normalizePatchPaths } from "@/lib/patch-paths";
import { cn } from "@/lib/utils";

export function filePath(file: FileData): string {
  return file.type === "delete" ? file.oldPath : file.newPath;
}

export function fileStats(file: FileData) {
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

/** The `index` revision the server gives a file it left out for size (repo-git.ts, TOO_LARGE_REVISION). */
const TOO_LARGE = "too-large";
const fileKey = (file: FileData) => `${file.oldPath}->${file.newPath}`;
const lineCount = (file: FileData) => file.hunks.reduce((n, hunk) => n + hunk.changes.length, 0);

/** A file with more changed lines than this (a lockfile, generated code) is drawn only when asked for. */
const LARGE_FILE_LINES = 1500;
/** About one diff line, for the space a file holds before its rows are drawn. */
const ROW_PX = 20;

/**
 * One file of the diff. A review can touch hundreds of files, each a table of rows, so a file's rows
 * are only built once it comes near the view (`eager` ones at once); until then it holds its place
 * with an empty box of about the right height. Built rows stay, so scrolling back is instant.
 */
export const FileDiff = memo(function FileDiff({
  file,
  eager,
  scroller,
}: {
  file: FileData;
  eager: boolean;
  scroller: React.RefObject<HTMLDivElement | null>;
}) {
  const lines = useMemo(() => lineCount(file), [file]);
  const [near, setNear] = useState(eager);
  const [showLarge, setShowLarge] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const draw = near || eager;

  useEffect(() => {
    const el = box.current;
    if (draw || !el) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
      root: scroller.current,
      rootMargin: "800px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [draw, scroller]);

  return (
    <div ref={box} className="border-b border-rule last:border-b-0">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-rule bg-paper-2 px-3 py-1.5 font-mono text-[11px] text-ink-2">
        <span className="label-mono">{file.type}</span>
        {file.type === "rename" ? `${file.oldPath} → ${file.newPath}` : filePath(file)}
      </div>
      {file.newRevision === TOO_LARGE ? (
        <p className="p-2 text-xs text-muted-foreground">Too large to show</p>
      ) : file.isBinary ? (
        <p className="p-2 text-xs text-muted-foreground">Binary file</p>
      ) : lines > LARGE_FILE_LINES && !showLarge ? (
        <p className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
          Large diff, not shown by default: <span className="num">{lines.toLocaleString()}</span> lines.
          <Button size="sm" variant="outline" onClick={() => setShowLarge(true)}>
            Show it
          </Button>
        </p>
      ) : draw ? (
        <Diff viewType="unified" diffType={file.type} hunks={file.hunks}>
          {(hunks) => hunks.map((hunk) => <Hunk key={hunk.content} hunk={hunk} />)}
        </Diff>
      ) : (
        <div style={{ height: lines * ROW_PX }} aria-hidden />
      )}
    </div>
  );
});

type Stats = Map<string, { add: number; del: number }>;

function DiffFileRow({
  file,
  label,
  depth,
  stats,
  selected,
  onSelect,
  inTree,
}: {
  file: FileData;
  label: ReactNode;
  depth: number;
  /** In the tree a file gets the folder rows' chevron slot and an icon, so it lines up under its folder. */
  inTree?: boolean;
  stats: Stats;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const path = filePath(file);
  const { add, del } = stats.get(fileKey(file)) ?? { add: 0, del: 0 };
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(path)}
        title={file.type === "rename" ? `${file.oldPath} → ${file.newPath}` : path}
        className={cn(
          "flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink",
          selected === path && "bg-paper-2 font-medium text-ink",
        )}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        {inTree && (
          <>
            <span className="size-3.5 shrink-0" aria-hidden />
            <FileIcon className="size-3.5 shrink-0 opacity-70" aria-hidden />
          </>
        )}
        <span className="flex min-w-0 flex-1 font-mono">{label}</span>
        <span className="num text-success-ink">+{add}</span>
        <span className="num text-danger-ink">−{del}</span>
      </button>
    </li>
  );
}

/** The changed files as a folder tree (a folder holding only one folder joined with it) or as full paths. */
function DiffFileRows({
  files,
  stats,
  selected,
  onSelect,
  view,
}: {
  files: FileData[];
  stats: Stats;
  selected: string | null;
  onSelect: (path: string) => void;
  view: FileView;
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const tree = useMemo(() => compactTree(buildTree(files, filePath)), [files]);
  const row = (file: FileData, label: ReactNode, depth: number) => (
    <DiffFileRow
      key={fileKey(file)}
      file={file}
      label={label}
      depth={depth}
      stats={stats}
      selected={selected}
      onSelect={onSelect}
      inTree={view === "tree"}
    />
  );

  if (view === "path") {
    return files.map((f) => {
      const path = filePath(f);
      const slash = path.lastIndexOf("/");
      return row(
        f,
        // A long folder path gives way first, so the file name stays readable.
        <>
          {slash >= 0 && <span className="min-w-0 truncate font-normal text-muted-foreground">{path.slice(0, slash + 1)}</span>}
          <span className="max-w-full shrink-0 truncate">{path.slice(slash + 1)}</span>
        </>,
        0,
      );
    });
  }

  const render = (nodes: TreeNode<FileData>[], depth: number): ReactNode =>
    nodes.map((node) => {
      if (node.item) return row(node.item, <span className="truncate">{node.name}</span>, depth);
      const open = !closed.has(node.path);
      return (
        <li key={`f:${node.path}`}>
          <FolderRow
            depth={depth}
            name={node.name}
            open={open}
            onToggle={() =>
              setClosed((prev) => {
                const next = new Set(prev);
                if (!next.delete(node.path)) next.add(node.path);
                return next;
              })
            }
          />
          {open && <ul>{render(node.children, depth + 1)}</ul>}
        </li>
      );
    });
  return render(tree, 0);
}

/** What changed since the task started. `actions` (the review buttons) sit beside Refresh; History shows it without them. */
export function DiffPanel({ taskId, version, actions }: { taskId: string; version?: string; actions?: ReactNode }) {
  const { data, loading, error, reload } = useApi<DiffResponse>(() => api.taskDiff(taskId), [taskId, version], `diff:${taskId}`);
  const files = useMemo(() => {
    if (!data?.patch.trim()) return [];
    try {
      return parseDiff(normalizePatchPaths(data.patch), { nearbySequences: "zip" });
    } catch {
      return null;
    }
  }, [data?.patch]);
  const stats = useMemo(() => new Map((files ?? []).map((f) => [fileKey(f), fileStats(f)])), [files]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<FileView>("tree");
  const scroller = useRef<HTMLDivElement>(null);
  const visible = files?.filter((f) => !selected || filePath(f) === selected) ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {data && (
          <span
            className="mr-auto flex min-w-0 items-center gap-1 font-mono text-[11px] text-muted-foreground"
            title={data.startedOn ? "Everything that changed in the checkout since the task started" : "Branch from an older version of the app"}
          >
            <GitBranchIcon className="size-3 shrink-0" />
            <span className="truncate">
              {data.startedOn
                ? `${data.ref} · changes since ${data.from.slice(0, 7)}${data.startedOn.ref !== data.ref ? ` (started on ${data.startedOn.ref})` : ""}`
                : `${data.ref} ← ${data.from.slice(0, 7)}`}
            </span>
          </span>
        )}
        <Button size="sm" variant="ghost" onClick={() => void reload()} disabled={loading}>
          <RefreshCwIcon className={cn(loading && "animate-spin")} /> Refresh
        </Button>
        {actions}
      </div>

      {loading && !data ? (
        <p className="text-[13px] text-muted-foreground">Loading diff…</p>
      ) : error && !data ? (
        <p className="text-[13px] text-muted-foreground">{error}</p>
      ) : files === null ? (
        <pre className="scroll-quiet min-h-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface p-3 font-mono text-xs">{data?.patch}</pre>
      ) : files.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">No changes in the checkout since the task started.</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
          <ul className="scroll-quiet max-h-40 shrink-0 overflow-auto lg:max-h-none lg:w-64 rounded-lg border border-rule bg-surface p-1.5 text-xs">
            <li className="mb-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className={cn(
                  "min-w-0 flex-1 cursor-pointer truncate whitespace-nowrap rounded-md px-2 py-1.5 text-left text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink",
                  !selected && "bg-paper-2 font-medium text-ink",
                )}
              >
                All files ({files.length})
              </button>
              <ViewToggle view={view} onView={setView} />
            </li>
            {data?.truncated && (
              <li className="px-2 py-1.5 text-muted-foreground">Some files aren't listed: the diff is over the size limit.</li>
            )}
            <DiffFileRows files={files} stats={stats} selected={selected} onSelect={setSelected} view={view} />
          </ul>
          <div ref={scroller} className="scroll-quiet min-h-0 min-w-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface">
            {visible.map((file, i) => (
              // The first files are on screen straight away; the rest are drawn as they scroll near.
              <FileDiff key={fileKey(file)} file={file} eager={i < 2} scroller={scroller} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Mark as finished + Discard: in the Diff tab, or on their own for Ask/Plan tasks (they change nothing, so no diff). */
export function ReviewActions({ task, onDone }: { task: TaskView; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
    <Button
      size="sm"
      variant="signal"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const ok = await attempt(api.finishTask(task.id));
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <CheckCheckIcon /> Mark as finished
    </Button>
    <ConfirmButton
      size="sm"
      variant="ghost"
      className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
      title="Discard this task?"
      description="Removes it from the queue. Nothing in the repo is touched: its changes stay where the agent left them."
      confirmLabel="Discard"
      disabled={busy}
      onConfirm={async () => {
        if (await attempt(api.discardTask(task.id))) onDone();
      }}
    >
      <Trash2Icon /> Discard
    </ConfirmButton>
    </>
  );
}
