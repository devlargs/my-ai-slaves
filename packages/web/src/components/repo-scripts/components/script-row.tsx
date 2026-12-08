import type { ScriptRun } from "@my-ai-slaves/shared";
import { ChevronRightIcon, Loader2Icon, PlayIcon, SquareIcon } from "lucide-react";
import type { ReactElement } from "react";
import { RunBadge } from "@/components/repo-scripts/components/run-badge";
import { ScriptOutput } from "@/components/repo-scripts/components/script-output";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ScriptRowProps {
  script: { name: string; command: string };
  pm: string;
  /** Its latest run, if any. */
  run: ScriptRun | undefined;
  /** Its output is shown (once it has a run). */
  outputOpen: boolean;
  busy: boolean;
  onToggleOutput: () => void;
  onRun: () => void;
  onStop: () => void;
}

/** One script: its command, its latest run's status, Run / Stop, and its output when opened. */
export function ScriptRow({ script, pm, run, outputOpen, busy, onToggleOutput, onRun, onStop }: ScriptRowProps): ReactElement {
  const running = run?.status === "running";
  const expanded = outputOpen && Boolean(run);
  return (
    <div className="rounded-lg border border-rule bg-surface">
      <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5">
        <button
          type="button"
          disabled={!run}
          onClick={onToggleOutput}
          aria-expanded={expanded}
          aria-label={`Output of ${script.name}`}
          className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-ink disabled:cursor-default disabled:opacity-30"
        >
          <ChevronRightIcon className={cn("size-3.5 transition-transform", expanded && "rotate-90")} />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-mono text-xs text-ink">
            {pm} run {script.name}
          </span>
          <span className="truncate font-mono text-[10.5px] text-muted-foreground" title={script.command}>
            {script.command}
          </span>
        </div>
        {run && <RunBadge run={run} />}
        {running ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={onStop}>
            {busy ? <Loader2Icon className="animate-spin" /> : <SquareIcon />} Stop
          </Button>
        ) : (
          <Button size="sm" variant="outline" disabled={busy} onClick={onRun}>
            {busy ? <Loader2Icon className="animate-spin" /> : <PlayIcon />} Run
          </Button>
        )}
      </div>
      {expanded && run && <ScriptOutput output={run.output} />}
    </div>
  );
}
