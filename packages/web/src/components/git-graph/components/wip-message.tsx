import type { WipSummary } from "@my-ai-slaves/shared";
import { FileMinusIcon, FilePenIcon, FilePlusIcon, TriangleAlertIcon } from "lucide-react";

export interface WipMessageProps {
  summary: WipSummary;
}

/** The WIP row's message: "// WIP" and how many files are modified, added and deleted. */
export function WipMessage({ summary }: WipMessageProps) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5 px-2">
      <span className="truncate text-muted-foreground italic">{summary.merging ? "// WIP (merging)" : "// WIP"}</span>
      {summary.conflicts > 0 && (
        <span className="flex items-center gap-0.5 text-warning-ink" title={`${summary.conflicts} conflicted`}>
          <TriangleAlertIcon className="size-3" />
          <span className="num">{summary.conflicts}</span>
        </span>
      )}
      {summary.modified > 0 && (
        <span className="flex items-center gap-0.5 text-warning-ink" title={`${summary.modified} modified`}>
          <FilePenIcon className="size-3" />
          <span className="num">{summary.modified}</span>
        </span>
      )}
      {summary.added > 0 && (
        <span className="flex items-center gap-0.5 text-success-ink" title={`${summary.added} added`}>
          <FilePlusIcon className="size-3" />
          <span className="num">{summary.added}</span>
        </span>
      )}
      {summary.deleted > 0 && (
        <span className="flex items-center gap-0.5 text-danger-ink" title={`${summary.deleted} deleted`}>
          <FileMinusIcon className="size-3" />
          <span className="num">{summary.deleted}</span>
        </span>
      )}
    </span>
  );
}
