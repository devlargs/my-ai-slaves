// A folder tree of slash-separated names (branches, changed files).

export interface TreeNode<T> {
  name: string;
  path: string;
  children: TreeNode<T>[];
  item?: T;
}

/** Splits "fix/announce-banner" style names into folders, folders first, then by name. */
export function buildTree<T>(items: T[], nameOf: (item: T) => string): TreeNode<T>[] {
  const root: TreeNode<T> = { name: "", path: "", children: [] };
  for (const item of items) {
    const parts = nameOf(item).split("/");
    let node = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join("/");
      const leaf = i === parts.length - 1;
      // Each item is its own leaf; folders are shared.
      let next = leaf ? undefined : node.children.find((c) => c.name === part && c.item === undefined);
      if (!next) {
        next = { name: part, path, children: [] };
        node.children.push(next);
      }
      if (leaf) next.item = item;
      node = next;
    });
  }
  const sort = (nodes: TreeNode<T>[]) => {
    nodes.sort((a, b) => Number(a.item !== undefined) - Number(b.item !== undefined) || a.name.localeCompare(b.name));
    for (const n of nodes) sort(n.children);
  };
  sort(root.children);
  return root.children;
}

/**
 * Joins a folder that holds only one folder with it ("openspec" › "changes" › "x" → "openspec/changes/x"), as
 * code editors do, so a deep path takes one row in a narrow list. The joined folder keeps the inner path.
 */
export function compactTree<T>(nodes: TreeNode<T>[]): TreeNode<T>[] {
  return nodes.map((node) => {
    if (node.item !== undefined) return node;
    let folder = node;
    let name = node.name;
    while (folder.children.length === 1 && folder.children[0]!.item === undefined) {
      folder = folder.children[0]!;
      name = `${name}/${folder.name}`;
    }
    return { name, path: folder.path, children: compactTree(folder.children) };
  });
}
