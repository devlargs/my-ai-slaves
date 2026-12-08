/** The open row after a click on `id`: it opens, or closes when it was the open one. */
export function toggleOpen(current: string | null, id: string): string | null {
  return current === id ? null : id;
}

/** A copy of the set with `id` in it. */
export function withId(set: ReadonlySet<string>, id: string): Set<string> {
  return new Set(set).add(id);
}

/** A copy of the set without `id`. */
export function withoutId(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  next.delete(id);
  return next;
}
