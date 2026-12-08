import { EyeIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface ReadOnlyBarProps {
  name: string;
  onBack: () => void;
  /** The Take over here button. */
  takeOver: ReactNode;
}

/** "Watch them read-only": the pages, with a bar on top instead of the overlay (changes are still refused). */
export function ReadOnlyBar({ name, onBack, takeOver }: ReadOnlyBarProps) {
  return (
    <div className="sticky top-0 z-30 border-b border-rule bg-paper-2 px-4 py-2 lg:px-8" role="status">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <EyeIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0">Read-only: My AI Slaves is active on {name}.</span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onBack}>
            Back
          </Button>
          {takeOver}
        </span>
      </div>
    </div>
  );
}
