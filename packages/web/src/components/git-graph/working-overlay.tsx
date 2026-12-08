import { Loader2Icon } from "lucide-react";

export interface WorkingOverlayProps {
  /** What's being done, e.g. "Pulling…". */
  label: string;
}

/** Covers the panes while an action runs and the graph is read again. */
export function WorkingOverlay({ label }: WorkingOverlayProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-20 flex cursor-progress items-center justify-center rounded-md bg-surface/70"
    >
      <span className="flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border border-rule bg-surface px-3.5 py-2 text-sm text-ink shadow-[0_4px_16px_oklch(0%_0_0/0.12)]">
        <Loader2Icon className="size-4 shrink-0 animate-spin text-muted-foreground" />
        <span className="truncate">{label}</span>
      </span>
    </div>
  );
}
