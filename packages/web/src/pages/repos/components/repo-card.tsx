import type { Repo, RepoView } from "@my-ai-slaves/shared";
import { AlertTriangleIcon } from "lucide-react";
import { GitGraphDialog } from "@/components/git-graph";
import { RepoPromptsEditor } from "@/components/repo-prompts";
import { RepoScriptsPanel } from "@/components/repo-scripts";
import { RepoTerminalDialog } from "@/components/repo-terminal";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ChainEditor } from "./chain-editor";
import { CommitterEditor } from "./committer-editor";
import { GithubIssuesEditor } from "./github-issues-editor";
import { LabelsEditor } from "./labels-editor";
import { RepoBranchField } from "./repo-branch-field";
import { RepoCardHeader } from "./repo-card-header";
import { RepoFolderEditor } from "./repo-folder-editor";
import { RepoNameField } from "./repo-name-field";
import { RepoPathOverlay } from "./repo-path-overlay";
import { useRepoCard } from "./use-repo-card";

interface RepoCardProps {
  repo: RepoView;
  allLabels: string[];
  expanded: boolean;
  /** Collapses / expands the card; without it (a repo opened from the grid) the card stays open. */
  onToggle?: () => void;
  onChange: (repo: Repo | RepoView) => void;
  onDeleted: () => void;
}

export function RepoCard({ repo, allLabels, expanded, onToggle, onChange, onDeleted }: RepoCardProps) {
  const card = useRepoCard(repo, onChange, onToggle);
  const { unreachable, pathMissing, locked, patch } = card;

  return (
    <Card id={`repo-${repo.id}`} className={cn("scroll-mt-4", locked && "bg-paper-2/60")} aria-disabled={locked || undefined}>
      <RepoCardHeader
        repo={repo}
        lock={{ unreachable, pathMissing, locked }}
        expanded={expanded}
        onToggle={onToggle}
        checking={card.checking}
        onCheckAgain={() => void card.checkAgain()}
        onOpenGraph={() => card.setGraphOpen(true)}
        onOpenTerminal={() => card.setTerminalOpen(true)}
        onSetPath={card.startSettingPath}
        onDeleted={onDeleted}
      />
      {/* Hidden, not unmounted: an unsaved repo prompt survives collapsing. */}
      <CardContent id={`repo-body-${repo.id}`} hidden={!expanded}>
        {unreachable && (
          <p className="mb-4 flex items-start gap-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-warning-ink">
            <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
            Unable to load the repo at this time. Its settings are locked until it&apos;s reachable again.
          </p>
        )}
        {/* Outside the locked settings: a folder that moved (unreachable) is fixed right here. */}
        {!repo.host && !pathMissing && <RepoFolderEditor repo={repo} onChange={onChange} />}
        <div className="relative">
        <div
          aria-hidden={pathMissing || undefined}
          className={cn(
            "grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2",
            pathMissing && "pointer-events-none opacity-55 select-none",
          )}
        >
        <fieldset disabled={locked} className={cn("flex min-w-0 flex-col gap-4", unreachable && !pathMissing && "opacity-55")}>
          <RepoNameField repo={repo} onSave={patch} />
          <RepoBranchField repo={repo} onSave={patch} />
          <LabelsEditor repo={repo} allLabels={allLabels} onSave={(labels) => patch({ labels })} />
          <ChainEditor repo={repo} onSave={(chain) => patch({ accountChain: chain })} />
          <CommitterEditor repo={repo} onSave={patch} />
          <GithubIssuesEditor repo={repo} onSave={patch} />
        </fieldset>
        <div className="flex min-w-0 flex-col gap-6">
          {/* Outside the locked settings: an unreachable repo's prompts stay readable (read-only). */}
          <fieldset disabled={pathMissing} className="min-w-0">
            <RepoPromptsEditor repoId={repo.id} readOnly={locked} />
          </fieldset>
          <fieldset disabled={locked} className={cn("min-w-0", unreachable && !pathMissing && "opacity-55")}>
            <RepoScriptsPanel repoId={repo.id} active={expanded && !locked} />
          </fieldset>
        </div>
        </div>
        {pathMissing && (
          <RepoPathOverlay
            repo={repo}
            editing={card.settingPath}
            onEditing={card.setSettingPath}
            onFixed={onChange}
            onHidden={onDeleted}
          />
        )}
        </div>
      </CardContent>
      <GitGraphDialog repoId={repo.id} repoName={repo.name} open={card.graphOpen} onOpenChange={card.setGraphOpen} />
      <RepoTerminalDialog repoId={repo.id} repoName={repo.name} open={card.terminalOpen} onOpenChange={card.setTerminalOpen} />
    </Card>
  );
}
