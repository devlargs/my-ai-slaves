import { PauseIcon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePauseQueue } from "./use-pause-queue";

/** Pauses the whole queue (runs stop and go back to pending, nothing starts) or resumes it. */
export function PauseQueueButton() {
  const { paused, busy, error, toggle } = usePauseQueue();
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2">
      {error && (
        <span className="truncate text-[11px] text-danger-ink" title={error}>
          {paused ? "Couldn't resume" : "Couldn't pause"}
        </span>
      )}
      {paused && !error && <span className="whitespace-nowrap text-[11px] font-medium text-warning-ink max-sm:hidden">Paused</span>}
      <Button
        size="sm"
        variant="outline"
        className="whitespace-nowrap"
        disabled={busy}
        onClick={() => void toggle()}
        title={paused ? "Start the queue again: the paused tasks run first" : "Stop the running tasks (their output stays) and start nothing until you resume"}
      >
        {paused ? <PlayIcon /> : <PauseIcon />} {paused ? "Resume queue" : "Pause queue"}
      </Button>
    </div>
  );
}
