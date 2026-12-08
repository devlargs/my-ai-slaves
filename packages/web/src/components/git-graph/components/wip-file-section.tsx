import type { CommitFile } from "@my-ai-slaves/shared";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FileList } from "@/components/git-graph/components/file-list";
import type { WipOpenFile, WipSection } from "@/components/git-graph/details.types";
import { sectionAllLabel } from "@/components/git-graph/details.utils";
import type { FileView } from "@/components/git-graph/files.types";
import { wipFileActionLabel } from "@/components/git-graph/git-graph.utils";

export interface WipFileSectionProps {
  section: WipSection;
  label: string;
  files: CommitFile[];
  open: boolean;
  onToggle: () => void;
  view: FileView;
  busy: boolean;
  openFile: WipOpenFile | null;
  onOpenFile: (section: WipSection, path: string) => void;
  onStage: (files: CommitFile[] | null) => void;
  onUnstage: (files: CommitFile[] | null) => void;
}

/** One of the WIP panel's lists (conflicted, unstaged or staged), with its stage / unstage buttons. */
export function WipFileSection({ section: key, label, files, open, onToggle, view, busy, openFile, onOpenFile, onStage, onUnstage }: WipFileSectionProps) {
  // Staging a conflicted file is how git is told it's resolved.
  const stages = key !== "staged";
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex flex-1 cursor-pointer items-center gap-1.5 py-1 text-left text-xs font-medium text-ink-2 hover:text-ink"
        >
          {open ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
          {label} <span className="num text-muted-foreground">({files.length})</span>
        </button>
        {files.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[11px]"
            disabled={busy}
            onClick={() => (key === "conflicted" ? onStage(files) : key === "unstaged" ? onStage(null) : onUnstage(null))}
          >
            {sectionAllLabel(key)}
          </Button>
        )}
      </div>
      {open &&
        (files.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">None.</p>
        ) : (
          <FileList
            files={files}
            view={view}
            openFile={openFile?.section === key ? openFile.path : null}
            onOpen={(path) => onOpenFile(key, path)}
            conflict={key === "conflicted"}
            action={{
              label: wipFileActionLabel(key),
              disabled: busy,
              onClick: (f) => (stages ? onStage([f]) : onUnstage([f])),
            }}
          />
        ))}
    </div>
  );
}
