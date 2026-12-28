import type { Repo, RepoView } from "@my-ai-slaves/shared";
import { AlertTriangleIcon } from "lucide-react";
import { GitGraphDialog } from "@/components/git-graph";
import { RepoTerminalDialog } from "@/components/repo-terminal";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { RepoCardHeader } from "./repo-card-header";
import { RepoPathOverlay } from "./repo-path-overlay";
import { RepoTabs } from "./repo-tabs";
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
      <div id={`repo-body-${repo.id}`} hidden={!expanded}>
        {unreachable && (
          <p className="mx-4 mb-2 flex items-start gap-1.5 rounded-md bg-warning-soft px-2.5 py-1.5 text-xs text-warning-ink">
            <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
            Unable to load the repo at this time. Its settings are locked until it&apos;s reachable again.
          </p>
        )}
        {/* One grid cell for both, so the card is as tall as the taller of the tabs and the overlay. */}
        <div className="grid grid-cols-1">
          <div inert={pathMissing} className={cn("col-start-1 row-start-1 min-w-0", pathMissing && "opacity-55 select-none")}>
            <RepoTabs
              repo={repo}
              allLabels={allLabels}
              lock={{ unreachable, pathMissing, locked }}
              active={expanded}
              onPatch={patch}
              onChange={onChange}
            />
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
      </div>
      <GitGraphDialog repoId={repo.id} repoName={repo.name} open={card.graphOpen} onOpenChange={card.setGraphOpen} />
      <RepoTerminalDialog repoId={repo.id} repoName={repo.name} open={card.terminalOpen} onOpenChange={card.setTerminalOpen} />
    </Card>
  );
}
