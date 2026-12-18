import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type MetaProps = { label: string; icon?: LucideIcon; value: ReactNode };

/** One row of a task's facts table: a small label (with its icon) on the left, its value (wrapping) on the right. */
export function Meta({ label, icon: Icon, value }: MetaProps) {
  return (
    <div className="contents">
      <dt className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] font-medium uppercase leading-5 tracking-[0.06em] text-muted-foreground">
        {Icon && <Icon aria-hidden className="size-3 shrink-0 opacity-70" />}
        {label}
      </dt>
      <dd className="min-w-0 break-words text-xs leading-5 text-ink">{value}</dd>
    </div>
  );
}
