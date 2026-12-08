import { CircleHelpIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { clampPollMinutes } from "../settings.utils";

interface IssuePollingFieldProps {
  enabled: boolean;
  minutes: number;
  onEnabledChange: (githubIssuePolling: boolean) => void;
  onMinutesChange: (githubIssuePollMinutes: number) => void;
}

export function IssuePollingField({ enabled, minutes, onEnabledChange, onMinutesChange }: IssuePollingFieldProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
    <div className="flex items-center gap-1.5">
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink select-none">
        <Switch checked={enabled} onCheckedChange={onEnabledChange} />
        Allow issue polling
      </label>
      <Tooltip content="While My AI Slaves is open, checks GitHub every few minutes (the interval beside it) for new issues on repos that have issue import turned on, and adds each one to the queue as a task. Uses the GitHub CLI's login (gh auth login); no token is stored. Nothing is checked while this is off or the app is closed.">
        <button
          type="button"
          aria-label="About issue polling"
          className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-ink"
        >
          <CircleHelpIcon className="size-3.5" />
        </button>
      </Tooltip>
    </div>
      <label className="flex items-center gap-2 text-[13px] whitespace-nowrap text-ink">
        Every
        <Input
          type="number"
          min={1}
          max={1440}
          value={minutes}
          onChange={(e) => onMinutesChange(clampPollMinutes(e.target.value))}
          disabled={!enabled}
          aria-label="Issue polling interval in minutes"
          className="h-8 w-20"
        />
        minutes
      </label>
    </div>
  );
}
