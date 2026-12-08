import { antigravitySettings } from "@my-ai-slaves/shared";
import { SaveIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useGeneralSettings } from "../hooks/use-general-settings";
import { numberOrOne } from "../settings.utils";
import { BasePromptField } from "./base-prompt-field";
import { CliSettings } from "./cli-settings";
import { IssuePollingField } from "./issue-polling-field";

export function GeneralSettingsCard() {
  const state = useGeneralSettings();
  const { data, draft, dirty, busy, fullscreen, setFullscreen, set, save } = state;

  if (!draft || !data) {
    return (
      <Card>
        <CardContent className="text-[13px] text-muted-foreground">Loading settings…</CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>General</CardTitle>
          {dirty && <Badge variant="warning">unsaved</Badge>}
        </div>
        <Button size="sm" disabled={!dirty || busy} onClick={() => void save()}>
          <SaveIcon /> Save
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <BasePromptField
          value={draft.basePrompt}
          onChange={(basePrompt) => set({ basePrompt })}
          fullscreen={fullscreen}
          onFullscreenChange={setFullscreen}
          dirty={dirty}
          saving={busy}
          onSave={() => void save()}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="max-parallel">Max tasks running at once (across repos)</Label>
            <Input
              id="max-parallel"
              type="number"
              min={1}
              max={16}
              value={draft.maxParallelTasks}
              onChange={(e) => set({ maxParallelTasks: numberOrOne(e.target.value) })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cooldown">Limit cooldown when no reset time is reported (minutes)</Label>
            <Input
              id="cooldown"
              type="number"
              min={1}
              value={draft.limitCooldownMinutes}
              onChange={(e) => set({ limitCooldownMinutes: numberOrOne(e.target.value) })}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink select-none">
            <Switch checked={draft.commitAvatars} onCheckedChange={(commitAvatars) => set({ commitAvatars })} />
            Show author avatars in the commit graph
          </label>
          <p className="text-[11px] text-muted-foreground">
            Off: authors show as initials and nothing leaves this machine. On: this app&rsquo;s server asks
            GitHub for each author&rsquo;s profile picture (through the gh CLI&rsquo;s login, by the author&rsquo;s
            email), then gravatar.com by a hash of their email when GitHub has none, else shows initials.
          </p>
        </div>

        <IssuePollingField
          enabled={draft.githubIssuePolling}
          minutes={draft.githubIssuePollMinutes}
          onEnabledChange={(githubIssuePolling) => set({ githubIssuePolling })}
          onMinutesChange={(githubIssuePollMinutes) => set({ githubIssuePollMinutes })}
        />

        <CliSettings
          claude={draft.providers["claude-code"]}
          cursor={draft.providers["cursor-agent"]}
          // Saved only once edited here (older settings files have none).
          gemini={antigravitySettings(draft)}
          state={state}
        />
        <p className="text-[11px] text-muted-foreground">Saved to .data/settings.json · last saved {data.updatedAt}</p>
      </CardContent>
    </Card>
  );
}
