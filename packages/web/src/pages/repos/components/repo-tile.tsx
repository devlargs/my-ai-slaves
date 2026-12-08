import type { RepoView } from "@my-ai-slaves/shared";
import { AlertTriangleIcon, GitGraphIcon, PlayIcon, ServerIcon } from "lucide-react";
import { useState } from "react";
import { GitGraphDialog } from "@/components/git-graph";
import { LabelBadge } from "@/components/label-badge";
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import { useLabelColor } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { repoLock } from "../repos.utils";
import { UnreachableTooltip } from "./unreachable-tooltip";

interface RepoTileProps {
  repo: RepoView;
  running: boolean;
  onOpen: () => void;
}

/** A repo as a folder tile in grid view; clicking it (or Enter) opens the repo's full card. */
export function RepoTile({ repo, running, onOpen }: RepoTileProps) {
  const colorOf = useLabelColor();
  const [graphOpen, setGraphOpen] = useState(false);
  const { unreachable, pathMissing, locked } = repoLock(repo);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${repo.name}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group relative flex h-full min-w-0 cursor-pointer flex-col gap-2 rounded-lg border border-rule bg-surface p-3 text-left transition-colors",
        "hover:border-rule-strong hover:bg-paper-2/40 focus-visible:outline-2 focus-visible:outline-(--color-focus)",
        locked && "bg-paper-2/60",
      )}
    >
      <div className="flex min-w-0 items-center justify-between gap-1">
        <span
          className={cn("truncate text-sm font-medium text-ink transition-colors group-hover:text-signal-ink", locked && "opacity-55")}
          title={`${repo.name}\n${repo.path}`}
        >
          {repo.name}
        </span>
        <span className="flex shrink-0 items-center gap-0.5">
          {unreachable && (
            <UnreachableTooltip message={repo.availability.message}>
              <span role="img" aria-label="Unable to load the repo at this time" className="flex size-6 items-center justify-center text-warning-ink">
                <AlertTriangleIcon className="size-4" />
              </span>
            </UnreachableTooltip>
          )}
          {!locked && (
            <Tooltip content="Commit graph (all branches)">
              <button
                type="button"
                aria-label={`Open the commit graph of ${repo.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setGraphOpen(true);
                }}
                className="flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-2 hover:text-signal-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
              >
                <GitGraphIcon className="size-3.5" />
              </button>
            </Tooltip>
          )}
        </span>
      </div>
      <div className={cn("flex min-w-0 flex-col gap-1.5", locked && "opacity-55")}>
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          {repo.labels.map((label) => (
            <LabelBadge key={label} label={label} color={colorOf(label)} className="max-w-full" />
          ))}
          {repo.host && (
            <Badge variant="outline" className="max-w-full gap-1 font-mono" title={`On ${repo.host} (SSH)`}>
              <ServerIcon className="size-3 shrink-0" />
              <span className="truncate">{repo.host}</span>
            </Badge>
          )}
          <Badge variant="outline" className="max-w-full font-mono" title="Base branch">
            <span className="truncate">{repo.defaultBranch}</span>
          </Badge>
        </span>
      </div>
      {(pathMissing || running) && (
        <span className="mt-auto flex flex-wrap gap-1">
          {pathMissing && <Badge variant="warning">path not set</Badge>}
          {running && (
            <Badge variant="success" className="gap-1" title="A script of this repo is running">
              <PlayIcon className="size-3" /> running
            </Badge>
          )}
        </span>
      )}
      {/* Its own events stay out of the tile (a click in the graph must not open the repo). */}
      <div className="contents" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <GitGraphDialog repoId={repo.id} repoName={repo.name} open={graphOpen} onOpenChange={setGraphOpen} />
      </div>
    </div>
  );
}
