import { XIcon } from "lucide-react";
import type { ReactElement } from "react";
import type { PromptSection } from "@/components/prompt-picker/prompt-picker.types";
import { boundChips } from "@/components/prompt-picker/prompt-picker.utils";

export interface BoundPromptChipsProps {
  sections: PromptSection[];
}

/** Chips for the prompts ticked for the message being written. */
export function BoundPromptChips({ sections }: BoundPromptChipsProps): ReactElement | null {
  const chips = boundChips(sections);
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Prompts sent with this message">
      {chips.map(({ section, id, prompt }) => {
        const Icon = section.icon;
        const name = prompt?.name ?? id;
        return (
          <li
            key={`${section.key}:${id}`}
            className="flex h-6 items-center gap-1 rounded-full border border-rule bg-paper-2 pr-0.5 pl-2.5 text-[11px] font-medium text-ink-2"
            title={`${section.title}: ${prompt?.body ?? ""}`}
          >
            <Icon className="size-3 text-muted-foreground" />
            {name}
            <button
              type="button"
              aria-label={`Don't send ${name}`}
              onClick={() => section.bound.setIds((prev) => prev.filter((x) => x !== id))}
              className="flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-3 hover:text-ink"
            >
              <XIcon className="size-3" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
