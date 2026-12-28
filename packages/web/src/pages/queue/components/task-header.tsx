import { shownStatus, type TaskView } from "@my-ai-slaves/shared";
import { ClockIcon } from "lucide-react";
import type { ReactNode } from "react";
import { TaskStatusBadge } from "@/components/status";
import { taskRepos } from "../queue-list.utils";
import { DiscardTaskButton } from "./discard-task-button";
import { PinTaskButton } from "./pin-task-button";
import { RepoGraphButton } from "./repo-graph-button";
import { TaskMeta } from "./task-meta";

type TaskHeaderProps = {
  task: TaskView;
  /** Under the facts: what the CLI received, then the tabs. */
  children: ReactNode;
};

/** The top of a task's pane: title, status, its actions, its facts and the waiting note. */
export function TaskHeader({ task, children }: TaskHeaderProps) {
  return (
    <div className="border-b border-rule px-4 lg:px-6 pt-4 pb-0">
      <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-1.5">
        <h2 className="title-display min-w-0 flex-1 basis-48 truncate text-lg leading-snug" title={task.title}>
          {task.title}
        </h2>
        <TaskStatusBadge status={shownStatus(task)} className="mt-1 shrink-0" />
        <RepoGraphButton repos={taskRepos(task)} />
        {(task.status === "pending" || task.status === "running") && !task.pinned && <DiscardTaskButton task={task} withLabel />}
        <PinTaskButton task={task} withLabel />
      </div>
      <TaskMeta task={task} />
      {task.waitingNote && (
        <div className="mt-2 flex items-start gap-1.5 text-xs text-warning-ink">
          <ClockIcon className="mt-px size-3.5 shrink-0" /> {task.waitingNote}
        </div>
      )}
      {children}
    </div>
  );
}
