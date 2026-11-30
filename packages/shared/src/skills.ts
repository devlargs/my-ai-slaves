import { z } from "zod";

/**
 * A repo's own Claude Code skill or custom command, as typed after "/" (`.claude/skills/<name>/SKILL.md`
 * → `/<name>`, `.claude/commands/frontend/component.md` → `/frontend:component`). Never starts with
 * "-" or "/", no spaces.
 */
export const SkillName = z.string().regex(/^[A-Za-z0-9][\w.:-]{0,99}$/);
export type SkillName = z.infer<typeof SkillName>;

/**
 * The skills the text invokes: each name that appears as `/<name>` at the start of the text or after
 * whitespace, and ends there or at whitespace (so a path like `src/review` or `/reviewer` doesn't
 * count for `review`). In the order they first appear, each once. Claude Code expands a `/<name>`
 * found anywhere in a `-p` prompt, so the message is where a skill is invoked: no text is added.
 */
export function skillRefs(text: string, names: readonly string[]): string[] {
  if (!text.includes("/") || names.length === 0) return [];
  const known = new Set(names);
  const found: string[] = [];
  for (const match of text.matchAll(/(?:^|\s)\/([A-Za-z0-9][\w.:-]*)(?=\s|$)/g)) {
    const name = match[1] as string;
    if (known.has(name) && !found.includes(name)) found.push(name);
  }
  return found;
}

/**
 * The "/word" being typed right before the caret, for the message box's skill menu: a "/" at the
 * start of the text or after whitespace, then the name typed so far, ending at the caret (and the
 * caret at the end of that word). `start` is where the "/" is.
 */
export function slashQuery(text: string, caret: number): { start: number; query: string } | null {
  const match = /(?:^|\s)\/([\w.:-]*)$/.exec(text.slice(0, caret));
  if (!match) return null;
  const next = text.charAt(caret);
  if (next && !/\s/.test(next)) return null;
  const query = match[1] as string;
  return { start: caret - query.length - 1, query };
}

/**
 * The skills whose name or description match what follows the "/", best first: names that start with
 * it, then names with a part (after ":", "-", "_" or ".") that does, then names and descriptions that
 * contain it. Case-insensitive; an empty query lists them all in their order.
 */
export function matchSkills<T extends { name: string; description: string }>(skills: readonly T[], query: string): T[] {
  const q = query.toLowerCase();
  if (!q) return [...skills];
  const rank = (s: T) => {
    const name = s.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.split(/[:\-_.]/).some((part) => part.startsWith(q))) return 1;
    if (name.includes(q)) return 2;
    if (s.description.toLowerCase().includes(q)) return 3;
    return -1;
  };
  return skills
    .map((s, i) => ({ s, i, r: rank(s) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.s);
}

/**
 * The text cut into plain runs and the `/<name>` words that invoke one of `names` (the same words
 * `skillRefs` finds), so the message box can highlight them. Joined back, the parts are the text.
 */
export function skillSegments(text: string, names: readonly string[]): { text: string; skill?: string }[] {
  if (!text.includes("/") || names.length === 0) return text ? [{ text }] : [];
  const known = new Set(names);
  const parts: { text: string; skill?: string }[] = [];
  let at = 0;
  for (const match of text.matchAll(/(^|\s)\/([A-Za-z0-9][\w.:-]*)(?=\s|$)/g)) {
    const name = match[2] as string;
    if (!known.has(name)) continue;
    const start = (match.index ?? 0) + (match[1] as string).length;
    if (start > at) parts.push({ text: text.slice(at, start) });
    parts.push({ text: `/${name}`, skill: name });
    at = start + name.length + 1;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}
