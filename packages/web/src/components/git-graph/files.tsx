import type { CommitFile } from "@my-ai-slaves/shared";
import { useMemo, useState } from "react";
import { FileList } from "@/components/git-graph/components/file-list";
import { FileStatusIcon } from "@/components/git-graph/components/file-status-icon";
import { ViewToggle } from "@/components/git-graph/components/view-toggle";
import { FILE_STATUS, type FileView } from "@/components/git-graph/files.types";
import { statusCounts } from "@/components/git-graph/files.utils";

export type { FileAction, FileView } from "@/components/git-graph/files.types";
export { FileList, ViewToggle };

export interface CommitFilesProps {
  files: CommitFile[];
  openFile: string | null;
  onOpen: (path: string) => void;
}

export function CommitFiles({ files, openFile, onOpen }: CommitFilesProps) {
  const [view, setView] = useState<FileView>("path");
  const counts = useMemo(() => statusCounts(files), [files]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        {counts.length === 0 && <span className="text-muted-foreground">No file changes.</span>}
        {counts.map(([status, n]) => (
          <span key={status} className="flex items-center gap-1">
            <FileStatusIcon status={status} />
            <span className="num">{n}</span> {FILE_STATUS[status].word}
          </span>
        ))}
      </div>
      {files.length > 0 && <ViewToggle view={view} onView={setView} />}
      <FileList files={files} view={view} openFile={openFile} onOpen={onOpen} />
    </div>
  );
}
