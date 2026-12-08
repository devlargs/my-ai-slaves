import type { CloudLock } from "@my-ai-slaves/shared";
import { EyeIcon } from "lucide-react";
import { RUNNING_SHOWN } from "@/components/active-machine-lock/active-machine-lock.types";
import { tasksText } from "@/components/active-machine-lock/active-machine-lock.utils";
import { Button } from "@/components/ui/button";

interface RunningHereNoteProps {
  running: CloudLock["running"];
  onWatch: () => void;
}

/** The tasks still running on this machine (they finish), and a way to watch them read-only. */
export function RunningHereNote({ running, onWatch }: RunningHereNoteProps) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-rule bg-surface px-3 py-2.5 text-[13px]">
      <span>{tasksText(running.length)} still running here and will finish.</span>
      <ul className="flex flex-col gap-0.5 text-muted-foreground">
        {running.slice(0, RUNNING_SHOWN).map((t) => (
          <li key={t.id} className="min-w-0 truncate">
            {t.title}
          </li>
        ))}
        {running.length > RUNNING_SHOWN && <li>and {running.length - RUNNING_SHOWN} more</li>}
      </ul>
      <Button size="sm" variant="link" className="self-start px-0" onClick={onWatch}>
        <EyeIcon />
        Watch {running.length === 1 ? "it" : "them"} (read-only)
      </Button>
    </div>
  );
}
