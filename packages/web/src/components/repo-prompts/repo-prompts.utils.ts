/** Adds the id if missing, else removes it (a new set). */
export function toggleId(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The list in the order of `ids` (ids not in the list are skipped). */
export function reorderByIds<T extends { id: string }>(list: readonly T[], ids: readonly string[]): T[] {
  const byId = new Map(list.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is T => Boolean(p));
}

/** The text field's Cmd/Ctrl+S. */
export function isSaveShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean }): boolean {
  return e.key === "s" && (e.metaKey || e.ctrlKey);
}
