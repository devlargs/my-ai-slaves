import { FileIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import type { FileData } from "react-diff-view";
import type { Stats } from "@/components/diff-panel/diff-panel.types";
import { fileKey, fileTitle, filePath } from "@/components/diff-panel/diff-panel.utils";
import { cn } from "@/lib/utils";

export interface DiffFileRowProps {
  file: FileData;
  label: ReactNode;
  depth: number;
  /** In the tree a file gets the folder rows' chevron slot and an icon, so it lines up under its folder. */
  inTree?: boolean;
  stats: Stats;
  selected: string | null;
  onSelect: (path: string) => void;
}

/** One changed file in the list, with its added and deleted line counts. */
export function DiffFileRow({ file, label, depth, stats, selected, onSelect, inTree }: DiffFileRowProps): ReactElement {
  const path = filePath(file);
  const { add, del } = stats.get(fileKey(file)) ?? { add: 0, del: 0 };
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(path)}
        title={fileTitle(file)}
        className={cn(
          "flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink",
          selected === path && "bg-paper-2 font-medium text-ink",
        )}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        {inTree && (
          <>
            <span className="size-3.5 shrink-0" aria-hidden />
            <FileIcon className="size-3.5 shrink-0 opacity-70" aria-hidden />
          </>
        )}
        <span className="flex min-w-0 flex-1 font-mono">{label}</span>
        <span className="num text-success-ink">+{add}</span>
        <span className="num text-danger-ink">−{del}</span>
      </button>
    </li>
  );
}
