import type { ReactElement } from "react";
import { PromptOptionRow } from "@/components/prompt-picker/components/prompt-option-row";
import type { PromptSection } from "@/components/prompt-picker/prompt-picker.types";
import { toggleTicked } from "@/components/prompt-picker/prompt-picker.utils";
import { cn } from "@/lib/utils";

export interface PickerSectionProps {
  section: PromptSection;
  first: boolean;
  onNavigate: () => void;
}

/** One list in the picker: its title, a Manage link, and its prompts to tick. */
export function PickerSection({ section, first, onNavigate }: PickerSectionProps): ReactElement {
  const { source, bound } = section;
  const selected = new Set(bound.ids);
  // Functional update: quick successive clicks each see the latest selection.
  const toggle = (id: string) => bound.setIds((prev) => toggleTicked(source.prompts, prev, id));

  return (
    <section className={cn(!first && "border-t border-rule")}>
      <div className="flex items-center justify-between px-3 pt-2 pb-1">
        <span className="label-mono truncate">{section.title}</span>
        <a
          href={section.manageHref}
          className="shrink-0 text-xs text-signal-ink underline-offset-4 hover:underline"
          onClick={onNavigate}
        >
          Manage
        </a>
      </div>
      {source.prompts.length === 0 ? (
        <p className="px-3 pb-3 text-[13px] leading-relaxed text-muted-foreground">
          {source.loadedFor === null ? "Loading…" : section.empty}
        </p>
      ) : (
        <ul className="p-1 pt-0" role="listbox" aria-multiselectable aria-label={section.title}>
          {source.prompts.map((p) => (
            <PromptOptionRow key={p.id} prompt={p} on={selected.has(p.id)} onToggle={toggle} />
          ))}
        </ul>
      )}
    </section>
  );
}
