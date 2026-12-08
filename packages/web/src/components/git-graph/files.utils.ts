import type { CommitFile } from "@my-ai-slaves/shared";

/** A copy of the set with the key flipped: removed when it was there, added when it wasn't. */
export function toggleKey<T>(set: ReadonlySet<T>, key: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** A path's folder part (with its trailing slash; null at the top level) and its file name. */
export function splitPath(path: string): { dir: string | null; name: string } {
  const slash = path.lastIndexOf("/");
  return { dir: slash >= 0 ? path.slice(0, slash + 1) : null, name: path.slice(slash + 1) };
}

/** How many files have each status, in the order the statuses first appear. */
export function statusCounts(files: CommitFile[]): [CommitFile["status"], number][] {
  const by = new Map<CommitFile["status"], number>();
  for (const f of files) by.set(f.status, (by.get(f.status) ?? 0) + 1);
  return [...by];
}
