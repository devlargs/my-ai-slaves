import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface FilterChipProps {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}

/** One label filter in the picker (a radio). */
export function FilterChip({ active, onClick, children }: FilterChipProps): ReactElement {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex h-5 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        active ? "border-ink bg-ink text-paper" : "border-rule bg-surface text-ink-2 hover:border-rule-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
