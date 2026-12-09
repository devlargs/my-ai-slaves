/**
 * The part of a markdown syntax-tree node the table helper reads: an element with a tag name and children, or a
 * text node with a value. Structural, so any tree from the markdown renderer fits without importing its types.
 */
export interface TableTreeNode {
  type: string;
  tagName?: string;
  value?: string;
  children?: TableTreeNode[];
}

/** The text inside a node, with its descendants' text joined in order. */
export function nodeText(node: TableTreeNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(nodeText).join("").trim();
}

function childrenTagged(node: TableTreeNode, tagName: string): TableTreeNode[] {
  return (node.children ?? []).filter((child) => child.tagName === tagName);
}

/** The rows of a table: those in its head and body sections, or directly under it when it has no sections. */
function tableRows(table: TableTreeNode): TableTreeNode[] {
  const sections = [...childrenTagged(table, "thead"), ...childrenTagged(table, "tbody"), ...childrenTagged(table, "tfoot")];
  const rowParents = sections.length > 0 ? sections : [table];
  return rowParents.flatMap((parent) => childrenTagged(parent, "tr"));
}

/**
 * Maps every body cell of a table to the heading of its column, so a narrow window can show each value under its
 * heading. A cell in a column with no heading (a ragged row) maps to "". Header cells are not in the map.
 */
export function cellHeadings(table: TableTreeNode): Map<object, string> {
  const headingRow = tableRows(table).find((row) => childrenTagged(row, "th").length > 0);
  const headings = headingRow ? childrenTagged(headingRow, "th").map(nodeText) : [];
  const cells = new Map<object, string>();
  for (const row of tableRows(table)) {
    if (row === headingRow) continue;
    childrenTagged(row, "td").forEach((cell, index) => {
      cells.set(cell, headings[index] ?? "");
    });
  }
  return cells;
}
