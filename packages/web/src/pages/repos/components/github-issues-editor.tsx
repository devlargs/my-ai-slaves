import { DEFAULT_ISSUE_TEMPLATE, type GithubIssueMode, type Repo, type UpdateRepoRequest } from "@my-ai-slaves/shared";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ISSUE_MODES } from "../repos.types";
import { RepoSettingRow } from "./repo-setting-row";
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
    <div className="-my-4 divide-y divide-rule">
      <RepoSettingRow
        label="Queue new issues"
        hint="New issues that match become tasks. Ones opened before you turned this on are left alone."
      >
        <Select aria-label="Import issues" value={mode} onValueChange={(v) => pickMode(v as GithubIssueMode)} options={ISSUE_MODES} />
        {mode === "any" && <span className="text-xs text-muted-foreground">Anyone can open an issue on a public repo.</span>}
        {mode === "label" && (
          <form
            className="flex w-full gap-2"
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
              className="max-w-sm"
            />
            {label.trim() && !(rule.mode === "label" && label.trim() === rule.label) && <Button type="submit">Save</Button>}
          </form>
        )}
      </RepoSettingRow>
      <RepoSettingRow
        label="Check now"
        hint={`Queues every open issue${mode === "off" ? "" : " that matches"}, even one queued before, unless it is on the queue now.`}
      >
        <Button
          type="button"
          variant="outline"
          disabled={checking || (mode === "label" && rule.mode !== "label")}
          onClick={() => void checkNow()}
        >
          {checking ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Check for issues
        </Button>
        {(mode !== "off" || checked || statusError) && statusText && (
          <span className="text-xs break-words text-muted-foreground">{statusText}</span>
        )}
      </RepoSettingRow>
      {mode !== "off" && (
        <>
          <RepoSettingRow
            label="Task message"
            htmlFor={`issue-template-${repo.id}`}
            hint={
              <>
                <span className="font-mono text-[11px]">{"{number} {title} {body} {url}"}</span> are filled in.
              </>
            }
          >
            <form
              className="flex w-full flex-col items-start gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void onSave({ githubIssues: { template } });
              }}
            >
              <Textarea
                id={`issue-template-${repo.id}`}
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                rows={8}
                maxLength={20000}
                className="font-mono text-xs"
              />
              {(template !== rule.template || template !== DEFAULT_ISSUE_TEMPLATE) && (
                <div className="flex flex-wrap items-center gap-2">
                  {template !== rule.template && <Button type="submit">Save</Button>}
                  {template !== DEFAULT_ISSUE_TEMPLATE && (
                    <Button variant="ghost" onClick={() => setTemplate(DEFAULT_ISSUE_TEMPLATE)}>
                      Reset to default
                    </Button>
                  )}
                </div>
              )}
            </form>
          </RepoSettingRow>
          <RepoSettingRow
            label="Close when finished"
            htmlFor={`issue-close-${repo.id}`}
            hint="Closes the issue on GitHub when you mark its task finished."
          >
            <span className="flex h-8 items-center">
              <Switch
                id={`issue-close-${repo.id}`}
                checked={rule.closeOnFinish}
                onCheckedChange={(closeOnFinish) => void onSave({ githubIssues: { closeOnFinish } })}
              />
            </span>
          </RepoSettingRow>
        </>
      )}
    </div>
  );
}
