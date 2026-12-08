import type { TaskView } from "@my-ai-slaves/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { useResizableWidth } from "@/components/resize-handle";
import { useRepoName } from "@/lib/hooks";
import { OPEN_TASK_EVENT, takeTaskToOpen } from "@/lib/open-task";
import { type QueueFilterStatus, statusCounts } from "@/lib/queue-order";
import { useStore } from "@/lib/store";
import { storageGet, storageRemove, storageSet } from "@/lib/utils";
import { EDITING_DRAFT_KEY } from "./drafts";
import { nextAfterRemoval, shownQueue } from "./queue-page.utils";

export interface QueuePageState {
  tasks: TaskView[];
  tasksLoaded: boolean;
  selectedId: string | null;
  selected: TaskView | null;
  showDetail: boolean;
  closeDetail: () => void;
  openTask: (id: string) => void;
  editingDraft: TaskView | null;
  setEditingDraftId: (id: string | null) => void;
  search: string;
  setSearch: (search: string) => void;
  statusFilter: QueueFilterStatus | null;
  setStatusFilter: (filter: QueueFilterStatus | null) => void;
  counts: Record<QueueFilterStatus, number>;
  filtering: boolean;
  shownTasks: TaskView[];
  listWidth: ReturnType<typeof useResizableWidth>;
}

export function useQueuePage(): QueuePageState {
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
    const next = nextAfterRemoval(before, tasks, selectedId);
    if (next !== undefined) setSelectedId(next);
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
  const shownTasks = useMemo(
    () => shownQueue(tasks, search, statusFilter, repoName),
    [tasks, search, statusFilter, repoName],
  );

  const listWidth = useResizableWidth({ key: "slaves.queueWidth", initial: 420, min: 300, max: 900, reserve: 640 });

  return {
    tasks,
    tasksLoaded,
    selectedId,
    selected,
    showDetail,
    closeDetail: () => setDetailOpen(false),
    openTask: (id) => {
      setSelectedId(id);
      setDetailOpen(true);
    },
    editingDraft,
    setEditingDraftId,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    counts,
    filtering,
    shownTasks,
    listWidth,
  };
}
