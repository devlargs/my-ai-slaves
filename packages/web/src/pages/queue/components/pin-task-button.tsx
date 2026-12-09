import type { TaskView } from "@my-ai-slaves/shared";
import { PinIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";
import { cn } from "@/lib/utils";

type PinTaskButtonProps = { task: TaskView; withLabel?: boolean };

/**
 * Pin a task waiting for review (listed first, locked until unpinned) or unpin it. Offered only for a
 * needs-review or pinned task; renders nothing otherwise.
 */
export function PinTaskButton({ task, withLabel = false }: PinTaskButtonProps) {
  const pinned = Boolean(task.pinned);
  if (!pinned && task.status !== "needs-review") return null;
  const label = pinned ? "Unpin" : "Pin";
  return (
    <Button
      size={withLabel ? "sm" : "icon-sm"}
      variant="ghost"
      className={cn("shrink-0", pinned ? "text-signal hover:text-signal" : "text-muted-foreground")}
      aria-label={`${label} ${task.title}`}
      aria-pressed={pinned}
      title={
        pinned
          ? "Pinned. Click to unpin: it can be marked finished or discarded again"
          : "Pin: keep it at the top of the queue; you can still reply, but it can't be marked finished or discarded until unpinned"
      }
      onClick={(e) => {
        e.stopPropagation();
        void attempt(api.pinTask(task.id, !pinned));
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <PinIcon className={pinned ? "fill-current" : undefined} />
      {withLabel && label}
    </Button>
  );
}
