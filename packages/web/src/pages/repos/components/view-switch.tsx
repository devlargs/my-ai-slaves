import { Tooltip } from "@/components/ui/tooltip";
import type { ReposView } from "@/lib/repos-view";
import { cn } from "@/lib/utils";
import { VIEWS } from "../repos.types";

interface ViewSwitchProps {
  view: ReposView;
  onPick: (view: ReposView) => void;
}

/** Grid / List switch for the Repos page. */
export function ViewSwitch({ view, onPick }: ViewSwitchProps) {
  return (
    <div role="radiogroup" aria-label="View" className="flex shrink-0 rounded-full border border-rule bg-surface p-0.5">
      {VIEWS.map(({ value, label, icon: Icon }) => {
        const active = view === value;
        return (
          <Tooltip key={value} content={`${label} view`}>
            <button
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${label} view`}
              onClick={() => onPick(value)}
              className={cn(
                "inline-flex size-6 cursor-pointer items-center justify-center rounded-full transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-focus)",
                active ? "bg-paper-3 text-ink" : "text-muted-foreground hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
