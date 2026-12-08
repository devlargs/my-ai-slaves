import { DEFAULT_ISSUE_TEMPLATE, type GithubIssueMode, type Repo, type UpdateRepoRequest } from "@my-ai-slaves/shared";
import { CircleHelpIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { ISSUE_MODES } from "../repos.types";
import { useGithubIssuesEditor } from "./use-github-issues-editor";

interface GithubIssuesEditorProps {
  repo: Repo;
  onSave: (body: UpdateRepoRequest) => Promise<unknown>;
}

/** Which new GitHub issues become queued tasks for this repo (checked while Settings' issue polling is on). */
export function GithubIssuesEditor({ repo, onSave }: GithubIssuesEditorProps) {
  const rule = repo.githubIssues;
  const { mode, pickMode, label, setLabel, template, setTemplate, checking, checked, checkNow, statusError, statusText } =
    useGithubIssuesEditor(repo, onSave);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <Label>GitHub issues</Label>
        <Tooltip content="New issues that match this rule become queued tasks for this repo. Issues opened before you turned this on are never imported automatically; Check for issues queues every open one that matches (Off = any open issue), even one queued before, unless it is on the queue now.">
          <button
            type="button"
            aria-label="About GitHub issue import"
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:text-ink"
          >
            <CircleHelpIcon className="size-3.5" />
          </button>
        </Tooltip>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Import issues" value={mode} onValueChange={(v) => pickMode(v as GithubIssueMode)} options={ISSUE_MODES} />
        <Button
          type="button"
          variant="outline"
          className="whitespace-nowrap"
          disabled={checking || (mode === "label" && rule.mode !== "label")}
          onClick={() => void checkNow()}
        >
          {checking ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Check for issues
        </Button>
      </div>
      {mode === "any" && <span className="text-[11px] text-muted-foreground">Anyone can open an issue on a public repo.</span>}
      {mode === "label" && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) void onSave({ githubIssues: { mode: "label", label: label.trim() } });
          }}
        >
          <Input
            aria-label="Issue label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label, e.g. ai"
            maxLength={50}
            className="min-w-0"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!label.trim() || (rule.mode === "label" && label.trim() === rule.label)}
          >
            Save
          </Button>
        </form>
      )}
      {mode !== "off" && (
        <>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave({ githubIssues: { template } });
            }}
          >
            <Textarea
              aria-label="Task message template"
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              rows={6}
              maxLength={20000}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                <span className="font-mono">{"{number} {title} {body} {url}"}</span> are filled in.
                {template !== DEFAULT_ISSUE_TEMPLATE && (
                  <>
                    {" "}
                    <button type="button" className="text-signal-ink hover:underline" onClick={() => setTemplate(DEFAULT_ISSUE_TEMPLATE)}>
                      Reset
                    </button>
                  </>
                )}
              </span>
              <Button type="submit" variant="outline" disabled={template === rule.template}>
                Save
              </Button>
            </div>
          </form>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink select-none">
            <Switch
              checked={rule.closeOnFinish}
              onCheckedChange={(closeOnFinish) => void onSave({ githubIssues: { closeOnFinish } })}
            />
            Close the issue when I mark the task finished
          </label>
        </>
      )}
      {(mode !== "off" || checked || statusError) && statusText && (
        <span className="text-[11px] break-words text-muted-foreground">{statusText}</span>
      )}
    </div>
  );
}
