import type { UserLabels } from "@/components/live-rows";
import { cn } from "@/lib/utils";
import { ItemOutput } from "./item-output";
import { TASK_LABELS } from "./live-output.types";
import { OutputToolbar } from "./output-toolbar";
import { RawOutput } from "./raw-output";
import { useLiveOutput } from "./use-live-output";

type LiveOutputProps = {
  taskId: string;
  labels?: UserLabels;
  emptyText?: string;
  /** The task is running now: shows that it's still working while nothing else moves. */
  running?: boolean;
};

export function LiveOutput({
  taskId,
  labels = TASK_LABELS,
  emptyText = "No output yet. It streams here while the task runs.",
  running = false,
}: LiveOutputProps) {
  const live = useLiveOutput(taskId, running);
  const { raw, fullScreen, items, rawLines } = live;

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        fullScreen ? "fixed inset-0 z-50 bg-paper p-3 lg:px-6 lg:py-4" : "h-full",
      )}
      role={fullScreen ? "dialog" : undefined}
      aria-modal={fullScreen ? true : undefined}
      aria-label={fullScreen ? "Output, full screen" : undefined}
    >
      <OutputToolbar
        raw={raw}
        onRaw={live.setRaw}
        full={live.full}
        onFull={live.setFull}
        fullScreen={fullScreen}
        onToggleFullScreen={live.toggleFullScreen}
      />
      <div
        ref={live.scrollRef}
        className="scroll-quiet min-h-0 flex-1 overflow-auto rounded-lg border border-rule bg-surface"
      >
        {live.closed ? (
          <p className="p-4 text-[13px] text-muted-foreground">
            This task is no longer available: its repository was hidden in Settings → Security.
          </p>
        ) : raw && rawLines.length === 0 ? (
          <p className="p-4 text-[13px] text-muted-foreground">No raw output kept for this task.</p>
        ) : !raw && items.length === 0 && !live.streaming && !live.working ? (
          <p className="p-4 text-[13px] text-muted-foreground">{emptyText}</p>
        ) : raw ? (
          <RawOutput lines={live.shownRaw} start={live.rawStart} hidden={live.hiddenRaw} onMore={live.moreRaw} />
        ) : (
          <ItemOutput live={live} labels={labels} running={running} />
        )}
      </div>
    </div>
  );
}
