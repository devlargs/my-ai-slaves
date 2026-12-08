import { type ReactElement, type ReactNode, useMemo, useState } from "react";
import type { FileData } from "react-diff-view";
import type { Stats } from "@/components/diff-panel/diff-panel.types";
import { fileKey, filePath, splitPath, toggleClosed } from "@/components/diff-panel/diff-panel.utils";
import { DiffFileRow } from "@/components/diff-panel/components/diff-file-row";
import type { FileView } from "@/components/git-graph/files";
import { FolderRow } from "@/components/git-graph/sidebar";
import { buildTree, compactTree, type TreeNode } from "@/components/git-graph/view-state";

export interface DiffFileRowsProps {
  files: FileData[];
  stats: Stats;
  selected: string | null;
  onSelect: (path: string) => void;
  view: FileView;
}

/** The changed files as a folder tree (a folder holding only one folder joined with it) or as full paths. */
export function DiffFileRows({ files, stats, selected, onSelect, view }: DiffFileRowsProps): ReactNode {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const tree = useMemo(() => compactTree(buildTree(files, filePath)), [files]);
  const row = (file: FileData, label: ReactNode, depth: number): ReactElement => (
    <DiffFileRow
      key={fileKey(file)}
      file={file}
      label={label}
      depth={depth}
      stats={stats}
      selected={selected}
      onSelect={onSelect}
      inTree={view === "tree"}
    />
  );

  if (view === "path") {
    return files.map((f) => {
      const { dir, name } = splitPath(filePath(f));
      return row(
        f,
        // A long folder path gives way first, so the file name stays readable.
        <>
          {dir && <span className="min-w-0 truncate font-normal text-muted-foreground">{dir}</span>}
          <span className="max-w-full shrink-0 truncate">{name}</span>
        </>,
        0,
      );
    });
  }

  const render = (nodes: TreeNode<FileData>[], depth: number): ReactNode =>
    nodes.map((node) => {
      if (node.item) return row(node.item, <span className="truncate">{node.name}</span>, depth);
      const open = !closed.has(node.path);
      return (
        <li key={`f:${node.path}`}>
          <FolderRow
            depth={depth}
            name={node.name}
            open={open}
            onToggle={() => setClosed((prev) => toggleClosed(prev, node.path))}
          />
          {open && <ul>{render(node.children, depth + 1)}</ul>}
        </li>
      );
    });
  return render(tree, 0);
}
