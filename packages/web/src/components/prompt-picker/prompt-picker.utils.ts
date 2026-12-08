import type { BoundChip, PromptOption, PromptSection } from "@/components/prompt-picker/prompt-picker.types";

/** A prompt's first line, for its one-line preview. */
export function firstLine(body: string): string {
  return body.trim().split("\n")[0] || "(empty)";
}

/** The ids of a list's default prompts, in list order. */
export function defaultIds(prompts: readonly Pick<PromptOption, "id" | "default">[]): string[] {
  return prompts.filter((p) => p.default).map((p) => p.id);
}

/** Ticks or unticks a prompt; the result is in list order. */
export function toggleTicked(prompts: readonly Pick<PromptOption, "id">[], ids: readonly string[], id: string): string[] {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return prompts.filter((p) => next.has(p.id)).map((p) => p.id);
}

/** Drops ticks for prompts no longer in the list (the same array when nothing changes). */
export function pruneTicked(ids: string[], prompts: readonly Pick<PromptOption, "id">[]): string[] {
  const next = ids.filter((id) => prompts.some((p) => p.id === id));
  return next.length === ids.length ? ids : next;
}

/** How many prompts are ticked over all sections. */
export function tickedCount(sections: readonly Pick<PromptSection, "bound">[]): number {
  return sections.reduce((n, s) => n + s.bound.ids.length, 0);
}

/** One chip per ticked prompt, section by section. */
export function boundChips(sections: PromptSection[]): BoundChip[] {
  return sections.flatMap((section) => {
    const byId = new Map(section.source.prompts.map((p) => [p.id, p]));
    return section.bound.ids.map((id) => ({ section, id, prompt: byId.get(id) }));
  });
}
