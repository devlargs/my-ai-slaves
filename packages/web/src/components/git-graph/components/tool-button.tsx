import { Loader2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ToolButtonProps {
  icon: ReactNode;
  label: string;
  title: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}

export function ToolButton({ icon, label, title, busy, disabled, onClick, className }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-w-11 cursor-pointer flex-col items-center gap-0.5 rounded-md px-1.5 py-1 lg:min-w-14 lg:px-2 text-[11px] text-ink-2 hover:bg-paper-2 hover:text-ink",
        "disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-2 [&_svg]:size-4",
        className,
      )}
    >
      {busy ? <Loader2Icon className="animate-spin" /> : icon}
      {label}
    </button>
  );
}
