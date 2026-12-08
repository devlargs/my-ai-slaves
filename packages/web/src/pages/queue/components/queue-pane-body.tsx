import { InboxIcon } from "lucide-react";
import { QueueList } from "../queue-list";
import type { QueuePageState } from "../use-queue-page";

type QueuePaneBodyProps = { page: QueuePageState };

/** The queue panel's scrolling part: connecting, empty, no match, or the list. */
export function QueuePaneBody({ page }: QueuePaneBodyProps) {
  return (
    <div className="scroll-quiet min-h-0 flex-1 overflow-auto px-3 py-3">
      {!page.tasksLoaded ? (
        <p className="px-1 text-[13px] text-muted-foreground">Connecting…</p>
      ) : page.tasks.length === 0 ? (
        <div className="flex flex-col items-start gap-2 px-1 pt-2">
          <InboxIcon className="size-5 text-muted-foreground" />
          <p className="text-[13px] text-ink-2">Nothing queued.</p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Write a task below. It runs on the first free account in the repo&apos;s chain.
          </p>
        </div>
      ) : page.shownTasks.length === 0 ? (
        <p className="px-1 text-[13px] text-muted-foreground">
          {page.search.trim() ? "No task matches your search." : "No task has this status."}
        </p>
      ) : (
        <QueueList
          tasks={page.shownTasks}
          reorderable={!page.filtering}
          selectedId={page.selectedId}
          editingDraftId={page.editingDraft?.id ?? null}
          onSelect={page.openTask}
          onOpenDraft={page.setEditingDraftId}
        />
      )}
    </div>
  );
}
