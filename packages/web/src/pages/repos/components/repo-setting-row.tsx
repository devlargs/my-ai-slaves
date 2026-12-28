import type { ReactNode } from "react";
import { Label } from "@/components/ui/input";

interface RepoSettingRowProps {
  label: string;
  /** The field the label names; without it the control names itself (`aria-label`). */
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
}

/** One setting: its name and help on the left, its control on the right (stacked on narrow windows). */
export function RepoSettingRow({ label, htmlFor, hint, children }: RepoSettingRowProps) {
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-2 py-4 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-0.5 md:pt-1.5">
        <Label htmlFor={htmlFor} className="text-[13px] text-ink">
          {label}
        </Label>
        {hint && <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex max-w-xl min-w-0 flex-col items-start gap-2">{children}</div>
    </div>
  );
}
