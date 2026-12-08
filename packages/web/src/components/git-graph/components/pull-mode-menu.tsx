import type { PullMode } from "@my-ai-slaves/shared";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PULL_LABELS, PULL_MODES } from "@/components/git-graph/toolbar.types";
import { cn } from "@/lib/utils";

export interface PullModeMenuProps {
  pullMode: PullMode;
  disabled: boolean;
  onPullMode: (mode: PullMode) => void;
}

/** The chevron beside Pull: picks what Pull does by default. */
export function PullModeMenu({ pullMode, disabled, onPullMode }: PullModeMenuProps) {
  const [menu, setMenu] = useState(false);
  return (
    <Popover open={menu} onOpenChange={setMenu}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Choose what Pull does"
          disabled={disabled}
          className="flex w-4 cursor-pointer items-center justify-center rounded-r-md text-ink-2 hover:bg-paper-2 hover:text-ink disabled:cursor-default disabled:opacity-40"
        >
          <ChevronDownIcon className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-1.5">
        <p className="px-2 pt-1 pb-2 text-xs text-muted-foreground">
          Select a default pull/fetch operation to execute when clicking this button
        </p>
        <div role="radiogroup" aria-label="Pull operation" className="flex flex-col">
          {PULL_MODES.map((mode) => {
            const on = mode === pullMode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  onPullMode(mode);
                  setMenu(false);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-paper-2 hover:text-ink",
                  on && "bg-signal-soft text-ink hover:bg-signal-soft",
                )}
              >
                <span
                  className={cn(
                    "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
                    on ? "border-signal" : "border-rule-strong",
                  )}
                >
                  {on && <span className="size-1.5 rounded-full bg-signal" />}
                </span>
                {PULL_LABELS[mode]}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
