import { matchesSearch, type TaskView } from "@my-ai-slaves/shared";
import { InboxIcon, MousePointerClickIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackBar, PanelHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
import { ResizeHandle, useResizableWidth } from "@/components/resize-handle";
import { useRepoName } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { api, ApiRequestError } from "@/lib/api";
import { setQueuePaused, useStore } from "@/lib/store";
import { cn, storageGet, storageRemove, storageSet } from "@/lib/utils";
import { Composer } from "./queue/composer";
import { EDITING_DRAFT_KEY } from "./queue/drafts";
import { QueueList } from "./queue/queue-list";
import { TaskDetail } from "./queue/task-detail";
import { OPEN_TASK_EVENT, takeTaskToOpen } from "@/lib/open-task";
import { byStatusGroup, filterByStatus, QUEUE_FILTER_STATUSES, type QueueFilterStatus, statusCounts } from "@/lib/queue-order";

export function QueuePage() {
  const tasks = useStore((s) => s.tasks);
  const tasksLoaded = useStore((s) => s.tasksLoaded);
  // A task sent here from another page (a reply from History) opens straight away.
  const [opened] = useState(takeTaskToOpen);
  const [selectedId, setSelectedId] = useState<string | null>(opened);
  const selected = tasks.find((t) => t.id === selectedId) ?? null;
  // Narrow windows show one pane at a time: the task opens when it is picked, not when it is auto-selected.
  const [detailOpen, setDetailOpen] = useState(opened !== null);
  const showDetail = detailOpen && selected !== null;
  // Asked for while this page is already showing (the commit graph opened from a task queued one): open it here.
  useEffect(() => {
    const open = (e: Event) => {
      takeTaskToOpen();
      setSelectedId((e as CustomEvent<string>).detail);
      setDetailOpen(true);
    };
    window.addEventListener(OPEN_TASK_EVENT, open);
    return () => window.removeEventListener(OPEN_TASK_EVENT, open);
  }, []);
  const previousTasks = useRef<TaskView[]>(tasks);
  // The draft loaded into the composer (queueing or saving it replaces it).
  const [editingDraftId, setEditingDraftIdState] = useState<string | null>(() => storageGet(EDITING_DRAFT_KEY));
  const setEditingDraftId = (id: string | null) => {
    setEditingDraftIdState(id);
    if (id) storageSet(EDITING_DRAFT_KEY, id);
    else storageRemove(EDITING_DRAFT_KEY);
  };
  const editingDraft = tasks.find((t) => t.id === editingDraftId && t.status === "draft") ?? null;
  // The loaded draft is gone (queued from elsewhere, discarded, deleted): the composer is a new task again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the setter only writes state and storage
  useEffect(() => {
    if (tasksLoaded && editingDraftId && !editingDraft) setEditingDraftId(null);
  }, [tasksLoaded, editingDraftId, editingDraft]);

  // When the open task leaves the queue (marked finished, discarded, deleted), open the task that was next in
  // line (or the one before it if it was last). With nothing left, fall back to the empty placeholder.
  useEffect(() => {
    const before = previousTasks.current;
    previousTasks.current = tasks;
    if (!selectedId || tasks.some((t) => t.id === selectedId)) return;
    const index = before.findIndex((t) => t.id === selectedId);
    if (index === -1) return;
    // Drafts open in the composer, not here.
    const remaining = new Set(tasks.filter((t) => t.status !== "draft").map((t) => t.id));
    const next =
      before.slice(index + 1).find((t) => remaining.has(t.id)) ??
      before
        .slice(0, index)
        .reverse()
        .find((t) => remaining.has(t.id));
    setSelectedId(next?.id ?? null);
  }, [tasks, selectedId]);

  // Auto-select the running task if nothing is selected.
  useEffect(() => {
    if (selectedId) return;
    const running = tasks.find((t) => t.status === "running");
    if (running) setSelectedId(running.id);
  }, [tasks, selectedId]);

  const repoName = useRepoName();
  const [search, setSearch] = useState("");
  // The status chips under the search box (one status at a time, like a tab; not remembered).
  const [statusFilter, setStatusFilter] = useState<QueueFilterStatus | null>(null);
  const counts = useMemo(() => statusCounts(tasks), [tasks]);
  const filtering = search.trim() !== "" || statusFilter !== null;
  // Running tasks first, then pending, then needing review, then the rest (each in queue order).
  const shownTasks = useMemo(
    () =>
      byStatusGroup(search.trim()
        ? filterByStatus(tasks, statusFilter).filter((t) =>
            matchesSearch(search, [
              t.title,
              t.message,
              t.id,
              t.status,
              t.currentAccount,
              t.pendingReply,
              ...[t.repo, ...t.extraRepos.map((x) => x.repo)].flatMap((r) => [r, repoName(r)]),
            ]),
          )
        : filterByStatus(tasks, statusFilter)),
    [tasks, search, statusFilter, repoName],
  );

  const listWidth = useResizableWidth({ key: "slaves.queueWidth", initial: 420, min: 300, max: 900, reserve: 640 });

  return (
    <div className="flex h-full min-h-0">
      <div
        className={cn("relative flex shrink-0 flex-col border-rule max-lg:w-full! lg:border-r", showDetail && "max-lg:hidden")}
        style={{ width: listWidth.width }}
      >
        <ResizeHandle {...listWidth} label="Resize the queue panel" className="max-lg:hidden" />
        <PanelHeader>
          <h2 className="title-display text-[15px]">Queue</h2>
          <span className="num rounded-full bg-paper-2 px-1.5 text-[11px] font-medium text-muted-foreground">
            {tasks.length}
          </span>
          <PauseQueueButton />
        </PanelHeader>
        {tasks.length > 0 && (
          <div className="border-b border-rule px-3 py-2">
            <SearchField value={search} onChange={setSearch} placeholder="Search the queue" />
            <StatusFilter value={statusFilter} onChange={setStatusFilter} total={tasks.length} counts={counts} />
          </div>
        )}
        <div className="scroll-quiet min-h-0 flex-1 overflow-auto px-3 py-3">
          {!tasksLoaded ? (
            <p className="px-1 text-[13px] text-muted-foreground">Connecting…</p>
          ) : tasks.length === 0 ? (
            <div className="flex flex-col items-start gap-2 px-1 pt-2">
              <InboxIcon className="size-5 text-muted-foreground" />
              <p className="text-[13px] text-ink-2">Nothing queued.</p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Write a task below. It runs on the first free account in the repo&apos;s chain.
              </p>
            </div>
          ) : shownTasks.length === 0 ? (
            <p className="px-1 text-[13px] text-muted-foreground">
              {search.trim() ? "No task matches your search." : "No task has this status."}
            </p>
          ) : (
            <QueueList
              tasks={shownTasks}
              reorderable={!filtering}
              selectedId={selectedId}
              editingDraftId={editingDraft?.id ?? null}
              onSelect={(id) => {
                setSelectedId(id);
                setDetailOpen(true);
              }}
              onOpenDraft={setEditingDraftId}
            />
          )}
        </div>
        <Composer editingDraft={editingDraft} onEditingDraftChange={setEditingDraftId} />
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-col", !showDetail && "max-lg:hidden")}>
        <BackBar label="Queue" onBack={() => setDetailOpen(false)} />
        <div className="scroll-quiet min-h-0 flex-1 max-lg:overflow-y-auto">
        {selected ? (
          <TaskDetail key={selected.id} task={selected} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
            <MousePointerClickIcon className="size-5 text-muted-foreground" />
            <p className="text-[13px] text-muted-foreground">Select a task to see its live output, diff and history.</p>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

const statusLabels: Record<QueueFilterStatus, string> = {
  pinned: "Pinned",
  running: "Running",
  pending: "Pending",
  "needs-review": "Review",
  interrupted: "Interrupted",
  draft: "Draft",
};

/** The queue's chips: All, Pinned, then each status, with their counts. */
function StatusFilter({
  value,
  onChange,
  total,
  counts,
}: {
  value: QueueFilterStatus | null;
  onChange: (value: QueueFilterStatus | null) => void;
  total: number;
  counts: Record<QueueFilterStatus, number>;
}) {
  const chips: { key: QueueFilterStatus | null; label: string; count: number }[] = [
    { key: null, label: "All", count: total },
    ...QUEUE_FILTER_STATUSES.map((s) => ({ key: s, label: statusLabels[s], count: counts[s] })),
  ];
  return (
    <div role="group" aria-label="Filter by status" className="mt-2 flex flex-wrap gap-1">
      {chips.map((c) => {
        const active = value === c.key;
        return (
          <button
            type="button"
            key={c.key ?? "all"}
            aria-pressed={active}
            // A second click on the picked status goes back to All.
            onClick={() => onChange(active ? null : c.key)}
            className={cn(
              "inline-flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
              active
                ? "border-signal/55 bg-signal-soft text-signal-ink"
                : "border-rule text-ink-2 hover:border-rule-strong hover:text-ink",
              !active && c.count === 0 && c.key !== null && "text-muted-foreground",
            )}
          >
            {c.label}
            <span className="num text-muted-foreground">{c.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Pauses the whole queue (runs stop and go back to pending, nothing starts) or resumes it. */
function PauseQueueButton() {
  const paused = useStore((s) => s.queuePaused);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      setQueuePaused((await api.pauseQueue(!paused)).paused);
    } catch (e) {
      if (!(e instanceof ApiRequestError && e.status === 401)) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2">
      {error && (
        <span className="truncate text-[11px] text-danger-ink" title={error}>
          {paused ? "Couldn't resume" : "Couldn't pause"}
        </span>
      )}
      {paused && !error && <span className="whitespace-nowrap text-[11px] font-medium text-warning-ink max-sm:hidden">Paused</span>}
      <Button
        size="sm"
        variant="outline"
        className="whitespace-nowrap"
        disabled={busy}
        onClick={() => void toggle()}
        title={paused ? "Start the queue again: the paused tasks run first" : "Stop the running tasks (their output stays) and start nothing until you resume"}
      >
        {paused ? <PlayIcon /> : <PauseIcon />} {paused ? "Resume queue" : "Pause queue"}
      </Button>
    </div>
  );
}
