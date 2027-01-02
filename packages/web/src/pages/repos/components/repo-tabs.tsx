import type { Repo, RepoView, UpdateRepoRequest } from "@my-ai-slaves/shared";
import { RepoPromptsEditor, useRepoPromptsEditor } from "@/components/repo-prompts";
import { RepoScriptsPanel, useRepoScripts } from "@/components/repo-scripts";
import { LiveDot } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { RepoLock } from "../repos.types";
import { backlogOf } from "../repos.utils";
import { BacklogTab } from "./backlog-tab";
import { GithubIssuesEditor } from "./github-issues-editor";
import { RepoSettingsTab } from "./repo-settings-tab";

interface RepoTabsProps {
  repo: RepoView;
  allLabels: string[];
  lock: RepoLock;
  /** The card is expanded: scripts load and are listened to. */
  active: boolean;
  onPatch: (body: UpdateRepoRequest) => Promise<Repo | undefined>;
  onChange: (repo: RepoView) => void;
}

/** Hidden, not unmounted, while another tab is picked: unsaved edits survive the switch. */
const PANEL = "p-4 data-[state=inactive]:hidden";
const COUNT = "num text-[11px] font-normal text-muted-foreground max-sm:hidden";

/** An opened repo: what's used daily (prompts, scripts) first, what's set once behind the later tabs. */
export function RepoTabs({ repo, allLabels, lock: { unreachable, pathMissing, locked }, active, onPatch, onChange }: RepoTabsProps) {
  const prompts = useRepoPromptsEditor(repo.id);
  const scripts = useRepoScripts(repo.id, active && !locked);
  const tasks = useStore((s) => s.tasks);
  const tasksLoaded = useStore((s) => s.tasksLoaded);
  const backlog = backlogOf(tasks, repo.id);
  const promptCount = prompts.prompts?.length ?? 0;
  const lockedClass = unreachable && !pathMissing ? "opacity-55" : "";

  return (
    <Tabs defaultValue="prompts" className="min-w-0">
      <TabsList className="px-4 max-sm:gap-3.5 max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:pb-px max-sm:*:shrink-0 max-sm:*:-outline-offset-2" aria-label={`${repo.name} sections`}>
        <TabsTrigger value="prompts">
          <span>
            <span className="max-sm:hidden">Repo </span>
            <span className="max-sm:capitalize">prompts</span>
          </span>
          {promptCount > 0 && <span className={COUNT}>{promptCount}</span>}
        </TabsTrigger>
        <TabsTrigger value="scripts">
          Scripts
          {scripts.scripts.length > 0 && <span className={COUNT}>{scripts.scripts.length}</span>}
          {scripts.runningCount > 0 && (
            <>
              <Badge variant="signal" className="max-sm:hidden">
                {scripts.runningCount} running
              </Badge>
              <span className="text-signal sm:hidden">
                <LiveDot />
                <span className="sr-only">{scripts.runningCount} running</span>
              </span>
            </>
          )}
        </TabsTrigger>
        <TabsTrigger value="backlogs">
          Backlogs
          {backlog.length > 0 && <span className={COUNT}>{backlog.length}</span>}
        </TabsTrigger>
        <TabsTrigger value="issues">
          <span>
            <span className="max-sm:hidden">GitHub </span>
            <span className="max-sm:capitalize">issues</span>
          </span>
        </TabsTrigger>
        <TabsTrigger value="settings">Settings</TabsTrigger>
      </TabsList>

      {/* Not locked: an unreachable repo's prompts stay readable (read-only). */}
      <TabsContent value="prompts" forceMount className={PANEL}>
        <RepoPromptsEditor repoId={repo.id} model={prompts} readOnly={locked} />
      </TabsContent>
      <TabsContent value="scripts" forceMount className={PANEL}>
        <fieldset disabled={locked} className={cn("min-w-0", lockedClass)}>
          <RepoScriptsPanel model={scripts} />
        </fieldset>
      </TabsContent>
      {/* Not locked either: moving a draft doesn't touch the repo. */}
      <TabsContent value="backlogs" forceMount className={PANEL}>
        <BacklogTab items={backlog} loaded={tasksLoaded} />
      </TabsContent>
      <TabsContent value="issues" forceMount className={PANEL}>
        <fieldset disabled={locked} className={cn("min-w-0", lockedClass)}>
          <GithubIssuesEditor repo={repo} onSave={onPatch} />
        </fieldset>
      </TabsContent>
      <TabsContent value="settings" forceMount className={PANEL}>
        <RepoSettingsTab
          repo={repo}
          allLabels={allLabels}
          locked={locked}
          showFolder={!repo.host && !pathMissing}
          lockedClass={lockedClass}
          onPatch={onPatch}
          onChange={onChange}
        />
      </TabsContent>
    </Tabs>
  );
}
