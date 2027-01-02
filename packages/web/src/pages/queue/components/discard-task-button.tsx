import type { TaskView } from "@my-ai-slaves/shared";
import { Trash2Icon } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { api, attempt } from "@/lib/api";

type DiscardTaskButtonProps = { task: TaskView; withLabel?: boolean };

/** Remove a task in any state, after confirming what is lost. Running tasks are stopped first. */
export function DiscardTaskButton({ task, withLabel = false }: DiscardTaskButtonProps) {
  const what = "removes it from the queue. Nothing in the repo is touched: its changes stay where the agent left them";
  return (
    // Stops clicks and keys (also from the dialog, which React bubbles through) from selecting the card.
    <span
      className="contents"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      role="presentation"
    >
      <ConfirmButton
        size={withLabel ? "sm" : "icon-sm"}
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        aria-label={`Discard ${task.title}`}
        title={`Discard “${task.title}”?`}
        description={
          task.status === "draft" ? (
            <p>Deletes {task.backlog ? "it from the backlog" : "the draft"}. It never ran, so nothing is kept in History.</p>
          ) : (
            <p>
              {task.status === "running" ? "Stops the run, then " : "This "}
              {what}. The task&apos;s record stays in History.
            </p>
          )
        }
        confirmLabel={task.status === "running" ? "Stop and discard" : "Discard"}
        onConfirm={() => attempt(api.discardTask(task.id))}
      >
        <Trash2Icon />
        {withLabel && "Discard"}
      </ConfirmButton>
    </span>
  );
}
