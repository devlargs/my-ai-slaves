import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface RepoIconActionProps {
  tooltip: string;
  label: string;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}

/** An icon action inside a repo's clickable header or tile. A span: a button can't hold another button. */
export function RepoIconAction({ tooltip, label, onClick, className, children }: RepoIconActionProps) {
  return (
    <Tooltip content={tooltip}>
      <span
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onClick();
          }
        }}
        className={cn(
          "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-2 hover:text-signal-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)",
          className,
        )}
      >
        {children}
      </span>
    </Tooltip>
  );
}
