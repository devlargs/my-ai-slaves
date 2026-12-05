import { type HistoryItem, type HistoryPage as HistoryPageData, NO_REPO, TASK_MODES, type TaskMode } from "@my-ai-slaves/shared";
import { ActivityIcon, FileDiffIcon, GitBranchIcon, HistoryIcon, RefreshCwIcon, Undo2Icon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DiffPanel } from "@/components/diff-panel";
import { LiveOutput } from "@/components/live-output";
import { BackBar, PanelHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
import { TaskStatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, attempt } from "@/lib/api";
import { useApi, useRepoName, useTaskSubscription } from "@/lib/hooks";
import { cn, formatTime } from "@/lib/utils";
import { openTaskInQueue } from "@/lib/open-task";
import { ReplyBox, TaskHistory } from "./queue/task-detail";
import { Linkified } from "@/components/linkified";

/** How many history items each lazy-loaded page fetches. */
const PAGE_SIZE = 50;

export function HistoryPage() {
  // A refresh (or coming back to the page) re-fetches as many items as are already shown, so the
  // list doesn't shrink back to the first page under the user.
  const shownRef = useRef(0);
  // The search runs on the server (History is paged), a moment after typing stops.
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const value = searchInput.trim();
    const t = setTimeout(() => setSearch(value), value ? 200 : 0);
    return () => clearTimeout(t);
  }, [searchInput]);
  const { data, setData, loading, reload } = useApi<HistoryPageData>(
    () => api.history(0, Math.max(PAGE_SIZE, Math.ceil(shownRef.current / PAGE_SIZE) * PAGE_SIZE), search),
    [search],
    search ? `history?q=${search}` : "history",
  );
  shownRef.current = data?.items.length ?? 0;
  const items = data?.items;
  const repoName = useRepoName();
  const [selected, setSelected] = useState<string | null>(null);
  const item = items?.find((h) => h.taskId === selected) ?? null;

  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const nextOffset = data?.nextOffset ?? null;
  const loadMore = useCallback(async () => {
    if (nextOffset === null || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await attempt(api.history(nextOffset, PAGE_SIZE, search));
      if (!page) return;
      setData((prev) => {
        const have = new Set(prev?.items.map((h) => h.taskId));
        return {
          items: [...(prev?.items ?? []), ...page.items.filter((h) => !have.has(h.taskId))],
          total: page.total,
          nextOffset: page.nextOffset,
        };
      });
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextOffset, setData, search]);

  // Load the next page when the end of the list scrolls into view.
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || nextOffset === null) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void loadMore(), {
      root: scrollRef.current,
      rootMargin: "0px 0px 300px 0px",
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [nextOffset, loadMore]);

  return (
    <div className="flex h-full min-h-0">
      <div className={cn("flex w-full shrink-0 flex-col border-rule lg:w-110 lg:border-r", item && "max-lg:hidden")}>
        <PanelHeader>
          <h2 className="title-display text-[15px]">History</h2>
          <span className="num rounded-full bg-paper-2 px-1.5 text-[11px] font-medium text-muted-foreground">
            {data?.total ?? 0}
          </span>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void reload()} disabled={loading}>
            <RefreshCwIcon className={cn(loading && "animate-spin")} /> Refresh
          </Button>
        </PanelHeader>
        <div className="border-b border-rule px-3 py-2">
          <SearchField value={searchInput} onChange={setSearchInput} placeholder="Search history" />
        </div>
        <div ref={scrollRef} className="scroll-quiet min-h-0 flex-1 overflow-auto px-3 py-3">
          {items?.length === 0 && (
            <p className="px-1 text-[13px] text-muted-foreground">
              {search ? "No task matches your search." : "Finished, failed and discarded tasks show up here."}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            {items?.map((h) => (
              <button
                type="button"
                key={h.taskId}
                onClick={() => setSelected(h.taskId)}
                className={cn(
                  "flex cursor-pointer flex-col gap-1 rounded-lg border bg-surface px-3 py-2.5 text-left transition-[border-color,box-shadow] duration-150",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
                  selected === h.taskId ? "border-signal/55 ring-3 ring-signal/10" : "border-rule hover:border-rule-strong",
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink" title={h.message}>
                    {h.title || h.message}
                  </span>
                  <TaskStatusBadge status={h.outcome} />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-muted-foreground">
                  <span>{repoName(h.repo)}</span>
                  {h.lastAccount && <span>· {h.lastAccount}</span>}
                  {h.branch && (
                    <span className="flex items-center gap-0.5">
                      <GitBranchIcon className="size-3" />
                      {h.branch}
                    </span>
                  )}
                  <span className="num ml-auto">{formatTime(h.endedAt)}</span>
                </div>
              </button>
            ))}
          </div>
          {nextOffset !== null && (
            <div ref={sentinelRef} className="flex justify-center py-3">
              <Button size="sm" variant="ghost" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? "Loading…" : `Load more (${(data?.total ?? 0) - (items?.length ?? 0)} left)`}
              </Button>
            </div>
          )}
        </div>
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-col", !item && "max-lg:hidden")}>
        <BackBar label="History" onBack={() => setSelected(null)} />
        <div className="scroll-quiet min-h-0 flex-1 max-lg:overflow-y-auto">
          {item ? (
            <HistoryDetail key={item.taskId} item={item} />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-[13px] text-muted-foreground">
              Select a task to see its full activity.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** An ended task: the same Live / Diff / History tabs as the queue's task view, read-only. */
function HistoryDetail({ item }: { item: HistoryItem }) {
  useTaskSubscription(item.taskId);
  const [tab, setTab] = useState("live");
  // The same request the History tab makes: whether a session was recorded to resume, and the task's mode.
  const { data: entries } = useApi(() => api.taskHistory(item.taskId), [item.taskId], `task-history:${item.taskId}`);
  const resumes = entries?.some((e) => e.data?.session !== undefined) ?? false;
  const lastMode = [...(entries ?? [])].reverse().find((e) => typeof e.data?.mode === "string")?.data?.mode;
  const mode: TaskMode = TASK_MODES.find((m) => m === lastMode) ?? "auto";
  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-0">
      <div className="border-b border-rule px-4 pt-4 lg:px-6">
        <div className="flex flex-wrap items-start justify-end gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="title-display text-lg leading-snug wrap-anywhere">{item.title}</h2>
            <div className="mt-1 font-mono text-[11px] text-muted-foreground">
              {item.taskId} · queued {formatTime(item.queuedAt)} · ended {formatTime(item.endedAt)}
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="whitespace-nowrap"
            title="Take it out of History and put it back on the queue as it was"
            onClick={() =>
              void attempt(api.restoreTask(item.taskId)).then((ok) => {
                if (ok !== undefined) openTaskInQueue(item.taskId);
              })
            }
          >
            <Undo2Icon /> Back to queue
          </Button>
        </div>
        <Tabs value={tab} onValueChange={setTab} className="mt-3">
          <TabsList className="border-b-0">
            <TabsTrigger value="live">
              <ActivityIcon /> Live
            </TabsTrigger>
            <TabsTrigger value="diff" disabled={item.repo === NO_REPO} title={item.repo === NO_REPO ? "No repository, so nothing to diff" : undefined}>
              <FileDiffIcon /> Diff
            </TabsTrigger>
            <TabsTrigger value="history">
              <HistoryIcon /> History
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col px-4 py-4 max-lg:h-[70dvh] max-lg:flex-none lg:px-6">
        <TabsContent value="live" className="flex min-h-0 flex-col">
          <LiveOutput taskId={item.taskId} emptyText="No output was logged for this task." />
        </TabsContent>
        <TabsContent value="diff" className="flex min-h-0 flex-col">
          {tab === "diff" && <DiffPanel taskId={item.taskId} />}
        </TabsContent>
        <TabsContent value="history" className="scroll-quiet min-h-0 overflow-auto">
          <TaskHistory taskId={item.taskId} />
        </TabsContent>
      </Tabs>
      <details open className="group mx-4 mb-3 rounded-lg border border-rule bg-surface text-xs open:pb-3 lg:mx-6">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-muted-foreground transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
          <span className="label-mono">Task message</span>
          <span className="ml-auto text-[11px] group-open:hidden">Show</span>
          <span className="ml-auto hidden text-[11px] group-open:inline">Hide</span>
        </summary>
        <pre className="scroll-quiet mx-3 max-h-40 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-2">
          <Linkified text={item.message} />
        </pre>
      </details>
      {entries && (
        <ReplyBox key={item.taskId} taskId={item.taskId} repo={item.repo} taskMode={mode} resumes={resumes} onSent={() => openTaskInQueue(item.taskId)} />
      )}
    </div>
  );
}
