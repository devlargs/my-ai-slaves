/**
 * What "Copy" on a reply's right-click menu takes: the text selected inside that reply, or the
 * whole reply as the agent wrote it (markdown) when nothing in it is selected.
 * `selection` is the selected text, or null when the selection isn't inside the reply.
 */
export function replyCopyText(reply: string, selection: string | null): string {
  return selection && selection.trim() !== "" ? selection : reply;
}

/** The selected text when the whole selection lies inside `root`, else null. */
export function selectionInside(root: Node, selection: Selection | null): string | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const { anchorNode, focusNode } = selection;
  if (!anchorNode || !focusNode || !root.contains(anchorNode) || !root.contains(focusNode)) return null;
  return selection.toString();
}
