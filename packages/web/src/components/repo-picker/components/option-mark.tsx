import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface OptionMarkProps {
  on: boolean;
  children: ReactNode;
}

/** The round tick in front of an option. */
export function OptionMark({ on, children }: OptionMarkProps): ReactElement {
  return (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full border",
        on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-surface",
      )}
      aria-hidden
    >
      {children}
    </span>
  );
}
