import type { CommitFile } from "@my-ai-slaves/shared";
import { type ReactNode, useMemo } from "react";
import { FileRow } from "@/components/git-graph/components/file-row";
import { FolderRow } from "@/components/git-graph/components/folder-row";
import type { FileAction, FileView } from "@/components/git-graph/files.types";
import { splitPath } from "@/components/git-graph/files.utils";
import { useToggleSet } from "@/components/git-graph/use-toggle-set";
import { buildTree, type TreeNode } from "@/components/git-graph/view-state";

export interface FileListProps {
  files: CommitFile[];
  view: FileView;
  openFile: string | null;
  onOpen: (path: string) => void;
  action?: FileAction;
  /** Files with unresolved conflicts: a warning sign instead of the status icon. */
  conflict?: boolean;
}

/** A list of changed files, as full paths or as a folder tree. */
export function FileList({ files, view, openFile, onOpen, action, conflict }: FileListProps) {
  const { closed, toggle } = useToggleSet<string>();
  const tree = useMemo(() => buildTree(files, (f) => f.path), [files]);

  const renderTree = (nodes: TreeNode<CommitFile>[], depth: number): ReactNode =>
    nodes.map((node) => {
      if (node.item) {
        return (
          <FileRow
            key={`i:${node.path}`}
            file={node.item}
            label={<span className="truncate">{node.name}</span>}
            depth={depth}
            active={openFile === node.item.path}
            onOpen={onOpen}
            action={action}
            conflict={conflict}
          />
        );
      }
      const open = !closed.has(node.path);
      return (
        <div key={`f:${node.path}`}>
          <FolderRow depth={depth} name={node.name} open={open} onToggle={() => toggle(node.path)} />
          {open && renderTree(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <div className="flex flex-col">
      {view === "path"
        ? files.map((f) => {
            const { dir, name } = splitPath(f.path);
            return (
              <FileRow
                key={f.path}
                file={f}
                depth={0}
                active={openFile === f.path}
                onOpen={onOpen}
                action={action}
                conflict={conflict}
                label={
                  // A long folder path gives way first, so the file name stays readable.
                  <>
                    {dir !== null && <span className="min-w-0 truncate text-muted-foreground">{dir}</span>}
                    <span className="max-w-full shrink-0 truncate">{name}</span>
                  </>
                }
              />
            );
          })
        : renderTree(tree, 0)}
    </div>
  );
}
