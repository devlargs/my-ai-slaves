import { Maximize2Icon, Minimize2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type OutputToolbarProps = {
  raw: boolean;
  onRaw: (on: boolean) => void;
  full: boolean;
  onFull: (on: boolean) => void;
  fullScreen: boolean;
  onToggleFullScreen: () => void;
};

/** The switches above the output: Full view, Raw output, Full screen. */
export function OutputToolbar({ raw, onRaw, full, onFull, fullScreen, onToggleFullScreen }: OutputToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 pb-2.5">
      {!raw && (
        <label
          className="flex cursor-pointer items-center gap-2 text-xs whitespace-nowrap text-muted-foreground select-none"
          title="Show every command and tool output in full, instead of one line each"
        >
          Full view
          <Switch checked={full} onCheckedChange={onFull} />
        </label>
      )}
      <label className="flex cursor-pointer items-center gap-2 text-xs whitespace-nowrap text-muted-foreground select-none">
        Raw output
        <Switch checked={raw} onCheckedChange={onRaw} />
      </label>
      <Button
        size="sm"
        variant="ghost"
        className="-my-1 -mr-1.5 whitespace-nowrap text-muted-foreground"
        onClick={onToggleFullScreen}
        title={fullScreen ? "Back to the pane (Esc)" : "Show the output full screen"}
        aria-pressed={fullScreen}
      >
        {fullScreen ? <Minimize2Icon /> : <Maximize2Icon />}
        {fullScreen ? "Exit full screen" : "Full screen"}
      </Button>
    </div>
  );
}
