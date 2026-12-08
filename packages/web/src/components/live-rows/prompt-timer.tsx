import { ClockIcon } from "lucide-react";
import { cn, formatDuration } from "@/lib/utils";
import { promptTimerState } from "./live-rows.utils";
import { useNow } from "./use-now";

type PromptTimerProps = { at?: number; endedAt?: number; ticking: boolean };

/** How long a prompt's run took, or has been going (counting up while it runs). */
export function PromptTimer({ at, endedAt, ticking }: PromptTimerProps) {
  const state = promptTimerState(at, endedAt, ticking);
  const live = state?.live ?? false;
  const now = useNow(live);
  if (state === null || at === undefined) return null;
  const seconds = ((endedAt ?? now) - at) / 1000;
  return (
    <span
      className={cn("flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums", live ? "text-signal-ink" : "text-muted-foreground")}
      title={live ? "Running for" : "This prompt's run took"}
    >
      <ClockIcon className="size-3" />
      {formatDuration(seconds)}
    </span>
  );
}
