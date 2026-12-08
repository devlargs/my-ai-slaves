import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface FilterChipProps {
  active: boolean;
  count: number;
  onClick: () => void;
  children: ReactNode;
}

export function FilterChip({ active, count, onClick, children }: FilterChipProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        active ? "border-ink bg-ink text-paper" : "border-rule bg-surface text-ink-2 hover:border-rule-strong hover:text-ink",
      )}
    >
      {children}
      <span className={cn("num text-[10px]", active ? "text-paper/70" : "text-muted-foreground")}>{count}</span>
    </button>
  );
}
