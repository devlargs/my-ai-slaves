import type { RunningScript } from "@my-ai-slaves/shared";
import { ChevronRightIcon, Loader2Icon, RotateCwIcon, ServerIcon, SquareIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn, formatTime } from "@/lib/utils";
import { RunOutput } from "@/pages/scripts/components/run-output";
import { ScriptPorts } from "@/pages/scripts/components/script-ports";

interface ScriptRowProps {
  script: RunningScript;
  expanded: boolean;
  onToggle: () => void;
  stopping: boolean;
  onStop: () => void;
  rerunning: boolean;
  onRerun: () => void;
}

export function ScriptRow({ script: s, expanded, onToggle, stopping, onStop, rerunning, onRerun }: ScriptRowProps) {
  const busy = stopping || rerunning;
  return (
    <div className="rounded-lg border border-rule bg-surface">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={`Output of ${s.commandLine} in ${s.repoName}`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          <ChevronRightIcon
            className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-90")}
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-mono text-[12.5px] text-ink">{s.commandLine}</span>
            <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <span className="truncate">{s.repoName}</span>
              {s.host && (
                <span className="flex shrink-0 items-center gap-1" title={`Runs on ${s.host}`}>
                  <ServerIcon className="size-3" /> {s.host}
                </span>
              )}
              <span className="shrink-0">· since {formatTime(s.startedAt)}</span>
            </span>
          </span>
        </button>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <ScriptPorts script={s} />
          <Badge variant="signal" className="shrink-0">
            <Loader2Icon className="size-3 animate-spin" /> running
          </Badge>
          <a href={`#/repos?repo=${encodeURIComponent(s.repoId)}`} className={buttonVariants({ size: "sm", variant: "ghost" })}>
            Repo
          </a>
          <Button size="sm" variant="outline" disabled={busy} onClick={onRerun}>
            {rerunning ? <Loader2Icon className="animate-spin" /> : <RotateCwIcon />} Re-run
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={onStop}>
            {stopping ? <Loader2Icon className="animate-spin" /> : <SquareIcon />} Stop
          </Button>
        </div>
      </div>
      {expanded && <RunOutput repoId={s.repoId} script={s.script} />}
    </div>
  );
}
