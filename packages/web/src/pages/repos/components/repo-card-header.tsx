import type { RepoView } from "@my-ai-slaves/shared";
import {
  AlertTriangleIcon,
  ChevronRightIcon,
  FolderGit2Icon,
  FolderOpenIcon,
  GitGraphIcon,
  Loader2Icon,
  RefreshCwIcon,
  ServerIcon,
  Trash2Icon,
} from "lucide-react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { LabelBadge } from "@/components/label-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { useLabelColor } from "@/lib/hooks";
import { thisMachine } from "@/lib/machine";
import { cn } from "@/lib/utils";
import type { RepoLock } from "../repos.types";
import { UnreachableTooltip } from "./unreachable-tooltip";

interface RepoCardHeaderProps {
  repo: RepoView;
  lock: RepoLock;
  expanded: boolean;
  /** Collapses / expands the card; without it (a repo opened from the grid) the header toggles nothing. */
  onToggle?: () => void;
  checking: boolean;
  onCheckAgain: () => void;
  onOpenGraph: () => void;
  onSetPath: () => void;
  onDeleted: () => void;
}

export function RepoCardHeader({
  repo,
  lock: { unreachable, pathMissing, locked },
  expanded,
  onToggle,
  checking,
  onCheckAgain,
  onOpenGraph,
  onSetPath,
  onDeleted,
}: RepoCardHeaderProps) {
  const colorOf = useLabelColor();
  // The header toggles the card in list view; a repo opened from the grid has nothing to toggle.
  const HeaderTag = onToggle ? "button" : "div";
  return (
    <CardHeader className={cn(!expanded && "border-b-0")}>
      <HeaderTag
        {...(onToggle
          ? { type: "button", onClick: onToggle, "aria-expanded": expanded, "aria-controls": `repo-body-${repo.id}` }
          : {})}
        className={cn(
          "-my-1 flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-md py-1 text-left sm:flex-nowrap",
          onToggle && "cursor-pointer",
          locked && "opacity-55",
        )}
      >
        {onToggle && (
          <ChevronRightIcon
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")}
          />
        )}
        <FolderGit2Icon className="size-4 shrink-0 text-muted-foreground" />
        <CardTitle className="min-w-0 truncate sm:shrink-0">{repo.name}</CardTitle>
        {!locked && (
          <Tooltip content="Commit graph (all branches)">
            <span
              role="button"
              tabIndex={0}
              aria-label={`Open the commit graph of ${repo.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenGraph();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenGraph();
                }
              }}
              className="-my-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-paper-2 hover:text-signal-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
            >
              <GitGraphIcon className="size-3.5" />
            </span>
          </Tooltip>
        )}
        {repo.labels.map((label) => (
          <LabelBadge key={label} label={label} color={colorOf(label)} className="shrink-0" />
        ))}
        {pathMissing && (
          <Badge variant="warning" className="shrink-0">
            path not set on {thisMachine}
          </Badge>
        )}
        {repo.host && (
          <Badge variant="outline" className="shrink-0 gap-1 font-mono" title={`On ${repo.host} (SSH)`}>
            <ServerIcon className="size-3" />
            {repo.host}
          </Badge>
        )}
        <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground max-sm:basis-full" title={repo.path}>
          {repo.path}
        </span>
        {!expanded && (
          <span className="ml-auto hidden shrink-0 items-center gap-1.5 sm:flex">
            <Badge variant="outline" className="font-mono">
              {repo.defaultBranch}
            </Badge>
            <span
              className={cn("text-[11px]", repo.accountChain.length ? "text-muted-foreground" : "text-danger-ink")}
              title={repo.accountChain.join(" → ")}
            >
              {repo.accountChain.length ? repo.accountChain.join(" → ") : "No accounts"}
            </span>
          </span>
        )}
      </HeaderTag>
      {unreachable && (
        <>
          <UnreachableTooltip message={repo.availability.message}>
            <span
              tabIndex={0}
              role="img"
              aria-label="Unable to load the repo at this time"
              className="flex size-7 shrink-0 cursor-help items-center justify-center rounded-full text-warning-ink focus-visible:outline-2 focus-visible:outline-(--color-focus)"
            >
              <AlertTriangleIcon className="size-4" />
            </span>
          </UnreachableTooltip>
          <Button size="sm" variant="ghost" disabled={checking} onClick={onCheckAgain}>
            {checking ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Check again
          </Button>
        </>
      )}
      {pathMissing && !expanded && (
        <Button size="sm" variant="outline" onClick={onSetPath}>
          <FolderOpenIcon /> <span className="max-sm:sr-only">Set the path</span>
        </Button>
      )}
      {repo.availability.state === "checking" && (
        <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label="Checking the repo" />
      )}
      <ConfirmButton
        size="sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger-ink"
        title={`Remove ${repo.name}?`}
        description="Unregisters the repository and deletes its prompts from .data/knowledge. Your repository on disk is not touched."
        confirmLabel="Remove"
        onConfirm={async () => {
          // Not attempt(): a refusal (tasks still in the queue) is thrown so the dialog shows it.
          await api.deleteRepo(repo.id);
          onDeleted();
        }}
      >
        <Trash2Icon /> <span className="max-sm:sr-only">Remove</span>
      </ConfirmButton>
    </CardHeader>
  );
}
