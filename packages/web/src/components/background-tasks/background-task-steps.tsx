import { LoaderIcon } from "lucide-react";
import { STEP_WINDOW } from "@/components/background-tasks/background-tasks.types";
import { droppedText } from "@/components/background-tasks/background-tasks.utils";
import { useTaskSteps } from "@/components/background-tasks/use-task-steps";
import { LiveRow, type UserLabels } from "@/components/live-rows";
import { Markdown } from "@/components/markdown";
import type { BackgroundTask } from "@/lib/store";

interface BackgroundTaskStepsProps {
  task: BackgroundTask;
  running: boolean;
  full: boolean;
  labels: UserLabels;
}

/** A background task's own messages and tool calls (live), and how it ended. */
export function BackgroundTaskSteps({ task, running, full, labels }: BackgroundTaskStepsProps) {
  const { ref, hidden, shown, showEarlier } = useTaskSteps(task);
  const isRunning = task.status === "running";

  return (
    <div ref={ref} className="scroll-quiet min-h-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface">
      <div className="flex flex-col gap-2 px-3.5 py-3">
        {task.dropped > 0 && (
          <p className="text-[11px] text-muted-foreground">{droppedText(task.dropped)} (only the newest are kept).</p>
        )}
        {hidden > 0 && (
          <button
            type="button"
            onClick={showEarlier}
            className="cursor-pointer self-start text-[11px] text-muted-foreground underline-offset-2 hover:text-ink hover:underline"
          >
            Show {Math.min(hidden, STEP_WINDOW * 2)} earlier of {hidden}
          </button>
        )}
        {shown.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: append-only (the cap drops from the front, counted in `dropped`)
          <div key={task.dropped + hidden + i} className="offscreen-skip">
            <LiveRow item={item} labels={labels} full={full} running={running && isRunning} ticking={false} />
          </div>
        ))}
        {task.items.length === 0 && (
          <p className="text-[13px] text-muted-foreground">
            {task.kind === "command"
              ? "A background command: the CLI reports what it runs and how it ended, not its output."
              : "No activity reported by the CLI yet."}
          </p>
        )}
        {isRunning && running && (
          <div className="flex items-center gap-2 px-2.5 py-1 text-[12px] text-muted-foreground">
            <LoaderIcon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
            Still running…
          </div>
        )}
        {task.summary && (
          <div className="mt-1 flex flex-col gap-1 rounded-md border border-rule bg-paper-2 px-3 py-2">
            <span className="label-mono text-[10px] text-muted-foreground">
              {task.status === "failed" ? "How it failed" : "Its summary"}
            </span>
            <Markdown>{task.summary}</Markdown>
          </div>
        )}
      </div>
    </div>
  );
}
