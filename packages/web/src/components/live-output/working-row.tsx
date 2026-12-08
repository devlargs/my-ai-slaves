import { LoaderIcon } from "lucide-react";
import { useNow } from "@/components/live-rows";
import { cn, formatDuration } from "@/lib/utils";
import { QUIET_MS } from "./live-output.types";
import { quietText } from "./live-output.utils";

type WorkingRowProps = { reason: string; since?: number; lastOutputAt: number | null };

/**
 * Shown under the output while the task runs and nothing is streaming or pending: what it's doing
 * (`workingReason`), how long the prompt has run, and when the CLI last wrote anything.
 */
export function WorkingRow({ reason, since, lastOutputAt }: WorkingRowProps) {
  const now = useNow(true);
  const quiet = lastOutputAt === null ? null : Math.max(0, now - lastOutputAt);
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5 text-[12px] text-muted-foreground">
      <LoaderIcon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
      <span className="min-w-0 break-words">{reason}…</span>
      {since !== undefined && <span className="font-mono text-[11px] tabular-nums">{formatDuration((now - since) / 1000)}</span>}
      {quiet !== null && (
        <span
          className={cn("text-[11px] whitespace-nowrap", quiet >= QUIET_MS && "text-warning-ink")}
          title="The last time the CLI wrote anything (output, thinking or a tool call)"
        >
          · {quietText(quiet)}
        </span>
      )}
    </div>
  );
}
