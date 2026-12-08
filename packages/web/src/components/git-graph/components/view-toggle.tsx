import { FolderTreeIcon, ListIcon } from "lucide-react";
import { FILE_VIEWS, type FileView } from "@/components/git-graph/files.types";
import { cn } from "@/lib/utils";

export interface ViewToggleProps {
  view: FileView;
  onView: (view: FileView) => void;
}

export function ViewToggle({ view, onView }: ViewToggleProps) {
  return (
    <div className="flex w-fit rounded-md border border-rule p-0.5">
      {FILE_VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onView(v)}
          className={cn(
            "flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-xs text-muted-foreground hover:text-ink",
            view === v && "bg-paper-2 text-ink",
          )}
        >
          {v === "path" ? <ListIcon className="size-3.5" /> : <FolderTreeIcon className="size-3.5" />}
          {v === "path" ? "Path" : "Tree"}
        </button>
      ))}
    </div>
  );
}
