import type { TaskView } from "@my-ai-slaves/shared";
import { ChevronRightIcon, Undo2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api, attempt } from "@/lib/api";
import { cn, formatTime } from "@/lib/utils";
import { DiscardTaskButton } from "@/pages/queue/components/discard-task-button";
import { backlogContents } from "../repos.utils";

interface BacklogRowProps {
  task: TaskView;
}

/** One backlog item: its title, its message when opened, Move to drafts and Discard. */
export function BacklogRow({ task }: BacklogRowProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-rule bg-surface">
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 py-1 pr-1.5 pl-2">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md py-1 text-left focus-visible:outline-2 focus-visible:outline-(--color-focus) max-sm:basis-full"
        >
          <ChevronRightIcon
            className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-90")}
          />
          <span className="min-w-0 truncate text-[13px] font-medium text-ink" title={task.title}>
            {task.title}
          </span>
          <span className="num ml-auto shrink-0 pl-2 text-[11px] text-muted-foreground">
            {[...backlogContents(task), formatTime(task.createdAt)].join(" · ")}
          </span>
        </button>
        <Button
          size="sm"
          variant="ghost"
          title="Back on the Queue page as a draft"
          aria-label={`Move ${task.title} to drafts`}
          onClick={() => void attempt(api.setBacklog(task.id, false))}
        >
          <Undo2Icon /> Move to drafts
        </Button>
        <DiscardTaskButton task={task} />
      </div>
      {open && (
        <p className="border-t border-rule p-3 text-[13px] leading-relaxed wrap-anywhere whitespace-pre-wrap text-ink-2">
          {task.message || "No message: only its prompts or files."}
        </p>
      )}
    </div>
  );
}
