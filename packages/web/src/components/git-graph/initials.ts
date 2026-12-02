/**
 * The author's initials when there is no picture: first name's letter + surname's (the last word's),
 * one letter for a one-word name. "Ralph Largo" → "RL", "ralph" → "R", "" → "?".
 */
export function initial(name: string): string {
  const words = name
    .replace(/[<(].*$/, "")
    .split(/[\s._-]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter(Boolean);
  const first = words[0];
  if (!first) return "?";
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const letter = (word: string | undefined) => (word ? (Array.from(word)[0] ?? "") : "");
  return (letter(first) + letter(last)).toUpperCase();
}
