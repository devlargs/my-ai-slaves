/**
 * The search boxes on the Queue and History pages: true when every word of `query` (case-insensitive) is found
 * in at least one of `fields`. An empty query matches everything.
 */
export function matchesSearch(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fields
    .filter((f): f is string => typeof f === "string" && f.length > 0)
    .join("\n")
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}
