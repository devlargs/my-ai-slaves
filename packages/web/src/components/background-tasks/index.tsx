import { BackgroundTaskRow } from "@/components/background-tasks/background-task-row";
import { BackgroundTaskView } from "@/components/background-tasks/background-task-view";
import { useBackgroundTasks } from "@/components/background-tasks/use-background-tasks";
import type { UserLabels } from "@/components/live-rows";
import { Dialog } from "@/components/ui/dialog";
import type { BackgroundTask } from "@/lib/store";

interface BackgroundTasksProps {
  tasks: BackgroundTask[];
  running: boolean;
  full: boolean;
  labels: UserLabels;
}

/**
 * What the CLI runs (or ran, this prompt) in the background: a row each, with its state, how long it
 * has run and its latest step. A click opens it.
 */
export function BackgroundTasks({ tasks, running, full, labels }: BackgroundTasksProps) {
  const { now, opened, open, close, runningCount } = useBackgroundTasks(tasks, running);

  return (
    <section aria-label="Background tasks" className="mt-1 flex flex-col overflow-hidden rounded-md border border-rule">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-rule bg-paper-2 px-2.5 py-1.5">
        <span className="label-mono text-[10px] whitespace-nowrap text-muted-foreground">Background tasks</span>
        <span className="font-mono text-[10px] whitespace-nowrap text-muted-foreground tabular-nums">
          {runningCount > 0 ? `${runningCount} running of ${tasks.length}` : tasks.length}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-rule">
        {tasks.map((task) => (
          <li key={task.id}>
            <BackgroundTaskRow task={task} now={now} onOpen={() => open(task.id)} />
          </li>
        ))}
      </ul>
      <Dialog open={opened !== null} onOpenChange={(isOpen) => !isOpen && close()}>
        {opened && <BackgroundTaskView task={opened} now={now} running={running} full={full} labels={labels} />}
      </Dialog>
    </section>
  );
}
