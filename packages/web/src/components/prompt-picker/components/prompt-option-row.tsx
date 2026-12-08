import { CheckIcon } from "lucide-react";
import type { ReactElement } from "react";
import type { PromptOption } from "@/components/prompt-picker/prompt-picker.types";
import { firstLine } from "@/components/prompt-picker/prompt-picker.utils";
import { cn } from "@/lib/utils";

export interface PromptOptionRowProps {
  prompt: PromptOption;
  on: boolean;
  onToggle: (id: string) => void;
}

/** One prompt in the picker: a tick box, its name (and "default"), and its first line. */
export function PromptOptionRow({ prompt: p, on, onToggle }: PromptOptionRowProps): ReactElement {
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={on}
        onClick={() => onToggle(p.id)}
        className="flex w-full cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-(--color-focus)"
      >
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
            on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-surface",
          )}
          aria-hidden
        >
          {on && <CheckIcon className="size-3" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-medium text-ink">{p.name}</span>
            {p.default && <span className="label-mono shrink-0 text-[10px] text-muted-foreground">default</span>}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">{firstLine(p.body)}</span>
        </span>
      </button>
    </li>
  );
}
