import type { TaskView } from "@my-ai-slaves/shared";
import { ArchiveIcon, CheckCheckIcon, PencilIcon, PlayIcon, RotateCcwIcon, SendIcon, XIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";
import { canGoToBacklog, editable, replyCancellable } from "../queue-list.utils";
import { DiscardTaskButton } from "./discard-task-button";
import { PinTaskButton } from "./pin-task-button";

type QueueCardActionsProps = {
  task: TaskView;
  current: boolean;
  onOpenDraft: (id: string) => void;
};

/** A click on an action never opens the card it's on. */
const quiet = (run: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  run();
};

/** The card's column of icon buttons: pin, edit, queue a draft, add it to the backlog, stop, resume, cancel a reply, retry, finish, discard. */
export function QueueCardActions({ task, current, onOpenDraft }: QueueCardActionsProps) {
  const draft = task.status === "draft";
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <PinTaskButton task={task} />
      {!task.pinned && editable(task) && (
        <Button
          size="icon-sm"
          variant="ghost"
          title={
            task.status === "running"
              ? "Edit: stop the run and put the message back in the composer as a draft (the repo is left as it is)"
              : "Edit: put the message back in the composer as a draft, off the queue until you queue it again"
          }
          aria-label={`Edit ${task.title}`}
          onClick={quiet(() => {
            void attempt(api.editTask(task.id)).then((draft) => {
              if (draft) onOpenDraft(draft.id);
            });
          })}
        >
          <PencilIcon />
        </Button>
      )}
      {draft && !current && (
        <Button
          size="icon-sm"
          variant="ghost"
          title="Queue it as it was saved, without opening it"
          aria-label={`Queue ${task.title}`}
          onClick={quiet(() => void attempt(api.queueDraft(task.id)))}
        >
          <SendIcon />
        </Button>
      )}
      {canGoToBacklog(task, current) && (
        <Button
          size="icon-sm"
          variant="ghost"
          title="Add to backlog: off the queue, kept for later in the repo's Backlogs tab"
          aria-label={`Add ${task.title} to backlog`}
          onClick={quiet(() => void attempt(api.setBacklog(task.id, true)))}
        >
          <ArchiveIcon />
        </Button>
      )}
      {task.status === "running" && (
        <Button
          size="icon-sm"
          variant="ghost"
          title="Stop (what it changed so far stays in the repo; you can retry or discard)"
          aria-label="Stop"
          onClick={quiet(() => void attempt(api.cancelTask(task.id)))}
        >
          <span aria-hidden className="block size-2.5 rounded-xs bg-ink" />
        </Button>
      )}
      {task.status === "pending" && task.paused && (
        <Button
          size="icon-sm"
          variant="ghost"
          title="Resume: run it again in its place in the queue"
          aria-label={`Resume ${task.title}`}
          onClick={quiet(() => void attempt(api.pauseTask(task.id, false)))}
        >
          <PlayIcon />
        </Button>
      )}
      {replyCancellable(task) && (
        <Button
          size="icon-sm"
          variant="ghost"
          title={task.waitingReply ? "Cancel the queued reply (the run goes on)" : "Cancel the queued reply (keeps the earlier work)"}
          aria-label="Cancel queued reply"
          onClick={quiet(() => void attempt(api.cancelReply(task.id)))}
        >
          <XIcon />
        </Button>
      )}
      {task.status === "interrupted" && !task.pinned && (
        <Button
          size="icon-sm"
          variant="ghost"
          title="Run it again in a new session (the repo is left as it is)"
          aria-label="Retry"
          onClick={quiet(() => void attempt(api.retryTask(task.id)))}
        >
          <RotateCcwIcon />
        </Button>
      )}
      {(task.status === "needs-review" || task.status === "interrupted") && !task.pinned && (
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground hover:bg-success-soft hover:text-success-ink"
          title="Mark as finished: off the queue, into History as done. Nothing in the repo is touched."
          aria-label={`Mark ${task.title} as finished`}
          onClick={quiet(() => void attempt(api.finishTask(task.id)))}
        >
          <CheckCheckIcon />
        </Button>
      )}
      {!task.pinned && <DiscardTaskButton task={task} />}
    </div>
  );
}
