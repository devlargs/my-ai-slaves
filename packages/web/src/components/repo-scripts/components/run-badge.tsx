import type { ScriptRunInfo } from "@my-ai-slaves/shared";
import { Loader2Icon } from "lucide-react";
import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";

export interface RunBadgeProps {
  run: ScriptRunInfo;
}

/** The latest run's status: running, done, failed (with its exit code) or stopped. */
export function RunBadge({ run }: RunBadgeProps): ReactElement {
  switch (run.status) {
    case "running":
      return (
        <Badge variant="signal" className="shrink-0">
          <Loader2Icon className="size-3 animate-spin" /> running
        </Badge>
      );
    case "done":
      return (
        <Badge variant="success" className="shrink-0">
          done
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" className="shrink-0" title={run.exitCode === null ? undefined : `Exit code ${run.exitCode}`}>
          failed{run.exitCode !== null ? ` (${run.exitCode})` : ""}
        </Badge>
      );
    case "stopped":
      return (
        <Badge variant="secondary" className="shrink-0">
          stopped
        </Badge>
      );
  }
}
