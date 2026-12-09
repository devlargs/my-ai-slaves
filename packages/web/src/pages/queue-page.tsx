import { MousePointerClickIcon } from "lucide-react";
import { BackBar, PanelHeader } from "@/components/page-header";
import { ResizeHandle } from "@/components/resize-handle";
import { SearchField } from "@/components/search-field";
import { cn } from "@/lib/utils";
import { Composer } from "./queue/composer";
import { PauseQueueButton } from "./queue/components/pause-queue-button";
import { QueuePaneBody } from "./queue/components/queue-pane-body";
import { StatusFilter } from "./queue/components/status-filter";
import { TaskDetail } from "./queue/task-detail";
import { useQueuePage } from "./queue/use-queue-page";

export function QueuePage() {
  const page = useQueuePage();
  const { tasks, selected, showDetail, listWidth } = page;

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
            <SearchField value={page.search} onChange={page.setSearch} placeholder="Search the queue" />
            <StatusFilter
              value={page.statusFilter}
              onChange={page.setStatusFilter}
              total={tasks.length}
              counts={page.counts}
              latest={page.latest}
              onToggleLatest={page.toggleLatest}
              canClear={page.canClear}
              onClear={page.clearFilters}
            />
          </div>
        )}
        <QueuePaneBody page={page} />
        <Composer editingDraft={page.editingDraft} onEditingDraftChange={page.setEditingDraftId} />
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-col", !showDetail && "max-lg:hidden")}>
        <BackBar label="Queue" onBack={page.closeDetail} />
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
