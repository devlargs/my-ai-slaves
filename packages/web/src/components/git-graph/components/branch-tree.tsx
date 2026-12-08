import type { ReactNode } from "react";
import { FolderRow } from "@/components/git-graph/components/folder-row";
import type { TreeNode } from "@/components/git-graph/view-state";

export interface BranchTreeProps<T extends { commit: string }> {
  nodes: TreeNode<T>[];
  depth: number;
  prefix: string;
  closed: Set<string>;
  toggle: (key: string) => void;
  render: (item: T, name: string, depth: number) => ReactNode;
}

export function BranchTree<T extends { commit: string }>({ nodes, depth, prefix, closed, toggle, render }: BranchTreeProps<T>) {
  return nodes.map((node) => {
    if (node.item) return <div key={`i:${node.path}`}>{render(node.item, node.name, depth)}</div>;
    const key = `${prefix}${node.path}`;
    const open = !closed.has(key);
    return (
      <div key={`f:${node.path}`}>
        <FolderRow depth={depth} name={node.name} open={open} onToggle={() => toggle(key)} />
        {open && <BranchTree nodes={node.children} depth={depth + 1} prefix={prefix} closed={closed} toggle={toggle} render={render} />}
      </div>
    );
  });
}
