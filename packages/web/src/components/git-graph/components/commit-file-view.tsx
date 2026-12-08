import type { CommitFile } from "@my-ai-slaves/shared";
import { ArrowLeftIcon } from "lucide-react";
import { FileDiff } from "@/components/diff-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { emptyDiffMessage } from "@/components/git-graph/details.utils";
import type { FileAction } from "@/components/git-graph/files.types";
import { useCommitFileView } from "@/components/git-graph/use-commit-file-view";

export interface CommitFileViewProps {
  files: CommitFile[];
  patch: string;
  /** Part of the patch was over the size limit and left out. */
  truncated?: boolean;
  path: string;
  /** Shown before the path, e.g. "Unstaged". */
  label?: string;
  /** "Stage File" / "Unstage File" for a WIP file. */
  action?: FileAction;
  onBack: () => void;
  onOpen: (path: string) => void;
}

/** One file's changes in the selected commit (or the WIP's staged / unstaged list), in place of the graph. */
export function CommitFileView({ files, patch, truncated, path, label, action, onBack, onOpen }: CommitFileViewProps) {
  const { scroller, parsed, file, index, prev, next } = useCommitFileView(files, patch, path);
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-rule bg-surface">
      <div className="flex shrink-0 items-center gap-2 border-b border-rule bg-paper-2 px-2 py-1">
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeftIcon /> Graph
        </Button>
        {label && <Badge variant="outline">{label}</Badge>}
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-2" title={path}>
          {path}
        </span>
        {action && files[index] && (
          <Button size="sm" variant="outline" disabled={action.disabled} onClick={() => action.onClick(files[index]!)}>
            {action.label}
          </Button>
        )}
        <span className="num text-[11px] text-muted-foreground">
          {index + 1} / {files.length}
        </span>
        <Button size="sm" variant="ghost" disabled={!prev} onClick={() => prev && onOpen(prev.path)}>
          Previous
        </Button>
        <Button size="sm" variant="ghost" disabled={!next} onClick={() => next && onOpen(next.path)}>
          Next
        </Button>
      </div>
      <div ref={scroller} className="scroll-quiet min-h-0 flex-1 overflow-auto">
        {file ? (
          <FileDiff key={path} file={file} eager scroller={scroller} />
        ) : (
          <p className="p-3 text-xs text-muted-foreground">{emptyDiffMessage(parsed === null, truncated)}</p>
        )}
      </div>
    </div>
  );
}
