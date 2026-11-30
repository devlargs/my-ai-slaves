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

/** Puts `/<name> ` at the start of the message (once), or takes it out again. */
export function toggleSkillRef(text: string, name: string): string {
  const pattern = new RegExp(`(^|\\s)\\/${name.replace(/[.]/g, "\\.")}(?=\\s|$)[ \\t]?`, "g");
  if (skillRefs(text, [name]).length > 0) return text.replace(pattern, "$1").replace(/^\s+/, "");
  return `/${name} ${text.replace(/^\s+/, "")}`;
}
