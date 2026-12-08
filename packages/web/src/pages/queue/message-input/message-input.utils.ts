/**
 * Replacing the "/word" at `start` with a picked skill: the range to replace and the text to type.
 * When a space already follows the word, no second one is added (the caret then steps over it).
 */
export function slashReplacement(
  value: string,
  start: number,
  query: string,
  name: string,
): { end: number; text: string; spaced: boolean } {
  const end = start + 1 + query.length;
  const spaced = /\s/.test(value.charAt(end));
  return { end, text: spaced ? `/${name}` : `/${name} `, spaced };
}

/** The menu row the arrow keys move to, wrapping around. */
export const stepActive = (active: number, down: boolean, count: number): number =>
  (active + (down ? 1 : count - 1)) % count;

/** Whether the "/word" at the caret is the same one the menu shows already. */
export const sameSlash = (
  prev: { start: number; query: string } | null,
  next: { start: number; query: string },
): boolean => prev !== null && prev.start === next.start && prev.query === next.query;
