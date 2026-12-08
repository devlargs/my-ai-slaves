import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface SectionHeaderProps {
  open: boolean;
  onToggle: () => void;
  icon: ReactNode;
  label: string;
  count: number;
  /** A small button beside the header (e.g. refresh). */
  action?: ReactNode;
}

export function SectionHeader({ open, onToggle, icon, label, count, action }: SectionHeaderProps) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        onClick={onToggle}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2 py-1.5 text-left text-[11px] font-medium text-ink-2 label-mono hover:text-ink"
      >
        {open ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
        {icon}
        <span className="flex-1 whitespace-nowrap">{label}</span>
        <span className="num text-signal-ink">{count}</span>
      </button>
      {action}
    </div>
  );
}
