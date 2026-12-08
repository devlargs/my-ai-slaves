import type { TaskView } from "@my-ai-slaves/shared";
import { SortableList } from "@/components/sortable-list";
import { QueueCard } from "./components/queue-card";
import { useQueueList } from "./use-queue-list";

type QueueListProps = {
  tasks: TaskView[];
  selectedId: string | null;
  editingDraftId: string | null;
  onSelect: (id: string) => void;
  /** A draft opens in the composer instead of the detail pane. */
  onOpenDraft: (id: string) => void;
  /** Off while a search or status filter narrows the list: an order of only the shown tasks would drop the others. */
  reorderable?: boolean;
};

export function QueueList({ tasks, selectedId, editingDraftId, onSelect, onOpenDraft, reorderable = true }: QueueListProps) {
  const { pendingIds, reorder } = useQueueList(tasks, reorderable);

  return (
    <SortableList
      items={tasks}
      getId={(t) => t.id}
      sortableIds={pendingIds}
      onReorder={reorder}
      renderItem={(task, handle) => {
        const draft = task.status === "draft";
        return (
          <QueueCard
            task={task}
            handle={handle}
            current={draft ? editingDraftId === task.id : selectedId === task.id}
            onOpen={() => (draft ? onOpenDraft(task.id) : onSelect(task.id))}
            onOpenDraft={onOpenDraft}
          />
        );
      }}
    />
  );
}
