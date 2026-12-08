import { ChevronRightIcon } from "lucide-react";
import { KIND_LABEL, STATUS_BADGE, STATUS_LABEL } from "@/components/background-tasks/background-tasks.types";
import { rowStep } from "@/components/background-tasks/background-tasks.utils";
import { KindIcon } from "@/components/background-tasks/kind-icon";
import { StatusIcon } from "@/components/background-tasks/status-icon";
import { Badge } from "@/components/ui/badge";
import { type BackgroundTask, backgroundElapsed } from "@/lib/store";
import { cn, formatDuration } from "@/lib/utils";

interface BackgroundTaskRowProps {
  task: BackgroundTask;
  now: number;
  onOpen: () => void;
}

/** One background task's row: its state, how long it has run and its latest step. */
export function BackgroundTaskRow({ task, now, onOpen }: BackgroundTaskRowProps) {
  const step = rowStep(task);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-left text-[12px] hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
      title={`Open ${task.description || "this background task"}`}
    >
      <span className="flex min-w-0 flex-1 basis-48 items-center gap-2">
        <StatusIcon status={task.status} />
        <KindIcon kind={task.kind} />
        <span className={cn("min-w-0 truncate text-ink", task.kind === "command" && "font-mono text-[11px]")}>
          {task.description || KIND_LABEL[task.kind]}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <Badge variant="outline">{KIND_LABEL[task.kind]}</Badge>
        {task.status !== "running" && <Badge variant={STATUS_BADGE[task.status]}>{STATUS_LABEL[task.status]}</Badge>}
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {formatDuration(backgroundElapsed(task, now) / 1000)}
        </span>
        <ChevronRightIcon className="size-3 text-muted-foreground" />
      </span>
      {step && (
        <span className="w-full truncate pl-5.5 font-mono text-[11px] text-muted-foreground" title={step}>
          {step}
        </span>
      )}
    </button>
  );
}
