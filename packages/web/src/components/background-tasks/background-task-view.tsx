import { BackgroundTaskSteps } from "@/components/background-tasks/background-task-steps";
import { KIND_LABEL, STATUS_BADGE, STATUS_LABEL } from "@/components/background-tasks/background-tasks.types";
import { taskFacts } from "@/components/background-tasks/background-tasks.utils";
import { KindIcon } from "@/components/background-tasks/kind-icon";
import { StatusIcon } from "@/components/background-tasks/status-icon";
import type { UserLabels } from "@/components/live-rows";
import { Badge } from "@/components/ui/badge";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { BackgroundTask } from "@/lib/store";
import { cn } from "@/lib/utils";

interface BackgroundTaskViewProps {
  task: BackgroundTask;
  now: number;
  running: boolean;
  full: boolean;
  labels: UserLabels;
}

/** One background task: what it is, how far it got, its own messages and tool calls (live), how it ended. */
export function BackgroundTaskView({ task, now, running, full, labels }: BackgroundTaskViewProps) {
  return (
    <DialogContent className="h-[min(85vh,52rem)] max-w-3xl gap-3 p-4 lg:p-5">
      <div className="flex flex-col gap-1.5 pr-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            <KindIcon kind={task.kind} />
            {KIND_LABEL[task.kind]}
          </Badge>
          <Badge variant={STATUS_BADGE[task.status]}>
            <StatusIcon status={task.status} className="size-3" />
            {STATUS_LABEL[task.status]}
          </Badge>
        </div>
        <DialogTitle className={cn("break-words", task.kind === "command" && "font-mono text-sm")}>
          {task.description || KIND_LABEL[task.kind]}
        </DialogTitle>
        <DialogDescription className="font-mono text-[11px] tabular-nums">{taskFacts(task, now)}</DialogDescription>
      </div>
      <BackgroundTaskSteps task={task} running={running} full={full} labels={labels} />
    </DialogContent>
  );
}
