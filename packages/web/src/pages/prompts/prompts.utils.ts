import type { SavedPromptView } from "@my-ai-slaves/shared";

/** The library shown alphabetically by name (case-insensitive, numbers in numeric order). */
export function sortByName(prompts: readonly SavedPromptView[]): SavedPromptView[] {
  return [...prompts].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
}

/** A copy of the set with `id` added, or removed when it was there. */
export function toggleInSet(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Whether a key press is Cmd/Ctrl + `key`. */
export function isModShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean }, key: string): boolean {
  return e.key === key && (e.metaKey || e.ctrlKey);
}

/** The prompt's first line, for its collapsed row. */
export function firstLine(body: string): string {
  return body.trim().split("\n")[0] || "(empty)";
}

/** "1 file", "3 files". */
export function filesLabel(count: number): string {
  return `${count} file${count === 1 ? "" : "s"}`;
}

/** The list with the saved prompt in place of its old copy. */
export function replacePrompt(
  list: SavedPromptView[] | undefined,
  saved: SavedPromptView,
): SavedPromptView[] | undefined {
  return list?.map((x) => (x.id === saved.id ? saved : x));
}
