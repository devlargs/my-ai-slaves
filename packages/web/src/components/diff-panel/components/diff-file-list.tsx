import type { ReactElement } from "react";
import type { FileData } from "react-diff-view";
import type { Stats } from "@/components/diff-panel/diff-panel.types";
import { DiffFileRows } from "@/components/diff-panel/components/diff-file-rows";
import { type FileView, ViewToggle } from "@/components/git-graph/files";
import { cn } from "@/lib/utils";

export interface DiffFileListProps {
  files: FileData[];
  stats: Stats;
  selected: string | null;
  onSelect: (path: string | null) => void;
  view: FileView;
  onView: (view: FileView) => void;
  truncated: boolean | undefined;
}

/** The left list: All files, the tree/path toggle, then each changed file. */
export function DiffFileList({ files, stats, selected, onSelect, view, onView, truncated }: DiffFileListProps): ReactElement {
  return (
    <ul className="scroll-quiet max-h-40 shrink-0 overflow-auto lg:max-h-none lg:w-64 rounded-lg border border-rule bg-surface p-1.5 text-xs">
      <li className="mb-1 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={cn(
            "min-w-0 flex-1 cursor-pointer truncate whitespace-nowrap rounded-md px-2 py-1.5 text-left text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink",
            !selected && "bg-paper-2 font-medium text-ink",
          )}
        >
          All files ({files.length})
        </button>
        <ViewToggle view={view} onView={onView} />
      </li>
      {truncated && (
        <li className="px-2 py-1.5 text-muted-foreground">Some files aren't listed: the diff is over the size limit.</li>
      )}
      <DiffFileRows files={files} stats={stats} selected={selected} onSelect={onSelect} view={view} />
    </ul>
  );
}
