import { shownStatus, type TaskView } from "@my-ai-slaves/shared";
import { ClockIcon, CornerDownRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { TaskStatusBadge } from "@/components/status";
import { cn } from "@/lib/utils";
import { queuedReply } from "../queue-list.utils";
import { QueueCardActions } from "./queue-card-actions";
import { QueueCardMeta } from "./queue-card-meta";

type QueueCardProps = {
  task: TaskView;
  /** The drag handle (pending tasks) from the sortable list. */
  handle: ReactNode;
  /** The open task, or the draft loaded in the composer. */
  current: boolean;
  onOpen: () => void;
  onOpenDraft: (id: string) => void;
};

/** One task in the queue: a click opens it (a draft opens in the composer). */
export function QueueCard({ task, handle, current, onOpen, onOpenDraft }: QueueCardProps) {
  const draft = task.status === "draft";
  const reply = queuedReply(task);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
      title={draft ? "Draft: never runs. Click to load it into the composer." : undefined}
      aria-current={current ? "true" : undefined}
      className={cn(
        "group flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2.5 transition-[border-color,box-shadow] duration-150",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-focus)",
        draft ? "border-dashed bg-paper" : "bg-surface",
        current
          ? "border-signal/55 ring-3 ring-signal/10"
          : draft
            ? "border-rule-strong hover:border-ink-2/40"
            : "border-rule hover:border-rule-strong",
      )}
    >
      <div className="pt-0.5">{handle}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink" title={task.message}>
            {task.title || task.message}
          </span>
          <TaskStatusBadge status={shownStatus(task)} className="shrink-0" />
        </div>
        <QueueCardMeta task={task} />
        {task.waitingNote && (
          <div className="mt-1.5 flex items-start gap-1 text-[11px] leading-snug text-warning-ink">
            <ClockIcon className="mt-px size-3 shrink-0" /> {task.waitingNote}
          </div>
        )}
        {reply && (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground" title={reply}>
            <CornerDownRightIcon className="size-3 shrink-0" />
            <span className="truncate">Reply queued: {reply}</span>
          </div>
        )}
      </div>
      <QueueCardActions task={task} current={current} onOpenDraft={onOpenDraft} />
    </div>
  );
}
