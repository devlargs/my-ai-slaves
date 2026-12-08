import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface VisibilityRowProps {
  shown: boolean;
  /** Drawn struck through: hidden here (also when hidden on this kind of computer only). */
  struck?: boolean;
  onChange: (shown: boolean) => void;
  name: string;
  children?: ReactNode;
}

export function VisibilityRow({ shown, struck = !shown, onChange, name, children }: VisibilityRowProps) {
  return (
    <label className="flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px]">
      <input type="checkbox" className="accent-signal" checked={shown} onChange={(e) => onChange(e.target.checked)} />
      <span className={cn("min-w-0 truncate", struck && "text-muted-foreground line-through")}>{name}</span>
      <span className="ml-auto flex shrink-0 items-center gap-2">{children}</span>
    </label>
  );
}
