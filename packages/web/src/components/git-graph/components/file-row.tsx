import type { CommitFile } from "@my-ai-slaves/shared";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { FileStatusIcon } from "@/components/git-graph/components/file-status-icon";
import type { FileAction } from "@/components/git-graph/files.types";
import { cn } from "@/lib/utils";

export interface FileRowProps {
  file: CommitFile;
  label: ReactNode;
  depth: number;
  active: boolean;
  onOpen: (path: string) => void;
  action?: FileAction;
  conflict?: boolean;
}

export function FileRow({ file, label, depth, active, onOpen, action, conflict }: FileRowProps) {
  return (
    <div
      className={cn(
        "group flex w-full items-center rounded-md text-xs text-ink-2 hover:bg-paper-2 hover:text-ink",
        active && "bg-signal-soft text-ink hover:bg-signal-soft",
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(file.path)}
        title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 pr-2 text-left"
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        {conflict ? (
          <TriangleAlertIcon className="size-3.5 shrink-0 text-warning-ink" aria-label="conflicted" />
        ) : (
          <FileStatusIcon status={file.status} />
        )}
        <span className="flex min-w-0 flex-1 font-mono">{label}</span>
      </button>
      {action && (
        <button
          type="button"
          disabled={action.disabled}
          onClick={() => action.onClick(file)}
          className="mr-1 hidden shrink-0 cursor-pointer rounded border border-rule bg-surface px-1.5 py-0.5 text-[11px] text-ink-2 group-hover:block hover:text-ink focus-visible:block disabled:cursor-default disabled:opacity-50"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
