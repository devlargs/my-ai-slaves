import type { TaskView } from "@my-ai-slaves/shared";
import { PauseIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLongRun } from "./use-long-run";

type LongRunCheckProps = { task: TaskView };

/**
 * Above the live output: the question a run asks after 20 minutes (keep it going, or pause it so the next task
 * starts), or Resume for a task you paused. Nothing otherwise.
 */
export function LongRunCheck({ task }: LongRunCheckProps) {
  const { busy, error, keepRunning, pause, resume } = useLongRun(task.id);
  const asking = task.status === "running" && task.askContinue === true;
  const paused = task.status === "pending" && task.paused === true;
  if (!asking && !paused) return null;
  return (
    <div role="status" className="flex flex-col gap-1.5 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning-ink">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-0 flex-1 basis-56">
          {asking
            ? "Still running after 20 minutes. Keep it going, or pause it so the next task can start?"
            : "Paused by you. Resume it to run it again in its place in the queue."}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {asking ? (
            <>
              <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy} onClick={() => void keepRunning()}>
                Keep running
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                disabled={busy}
                title="Stop this run (its output stays) and let the next task start; resume it later"
                onClick={() => void pause()}
              >
                <PauseIcon /> Pause and run next
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" className="whitespace-nowrap" disabled={busy} onClick={() => void resume()}>
              <PlayIcon /> Resume
            </Button>
          )}
        </div>
      </div>
      {error && <span className="text-danger-ink">{error}</span>}
    </div>
  );
}
