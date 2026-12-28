import type { RepoView } from "@my-ai-slaves/shared";
import {
  AlertTriangleIcon,
  ChevronRightIcon,
  FolderOpenIcon,
  GitGraphIcon,
  Loader2Icon,
  RefreshCwIcon,
  ServerIcon,
  TerminalIcon,
  Trash2Icon,
} from "lucide-react";
import { ConfirmButton } from "@/components/confirm-dialog";
import { LabelBadge } from "@/components/label-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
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
  onOpenTerminal: () => void;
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
  onOpenTerminal,
  onSetPath,
  onDeleted,
}: RepoCardHeaderProps) {
  const colorOf = useLabelColor();
  // The header toggles the card in list view; a repo opened from the grid is the page's subject instead.
  const HeaderTag = onToggle ? "button" : "div";
  const TitleTag = onToggle ? "h3" : "h1";
  return (
    <CardHeader className={cn("border-b-0", expanded && "py-3.5")}>
      <HeaderTag
        {...(onToggle
          ? { type: "button", onClick: onToggle, "aria-expanded": expanded, "aria-controls": `repo-body-${repo.id}` }
          : {})}
        className={cn(
          "-my-1 flex min-w-0 flex-1 items-start gap-2 rounded-md py-1 text-left max-sm:basis-full",
          onToggle && "cursor-pointer focus-visible:outline-2 focus-visible:outline-(--color-focus)",
          locked && "opacity-55",
        )}
      >
        {onToggle && (
          <ChevronRightIcon
            className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")}
          />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <TitleTag className={cn("title-display min-w-0 truncate", onToggle ? "text-sm" : "text-lg leading-tight")}>
              {repo.name}
            </TitleTag>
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
          </span>
          <span className="flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
            <span className="min-w-0 truncate font-mono" title={repo.path}>
              {repo.path}
            </span>
            {!expanded && (
              <span className="hidden min-w-0 shrink-0 items-center gap-2 sm:flex">
                <span aria-hidden>·</span>
                <span className="font-mono">{repo.defaultBranch}</span>
                <span aria-hidden>·</span>
                <span
                  className={cn("max-w-60 truncate", !repo.accountChain.length && "text-danger-ink")}
                  title={repo.accountChain.join(" → ")}
                >
                  {repo.accountChain.length ? repo.accountChain.join(" → ") : "No accounts"}
                </span>
              </span>
            )}
          </span>
        </span>
      </HeaderTag>
      <div className={cn("flex shrink-0 items-center gap-1.5", onToggle && !expanded && "max-sm:pl-6")}>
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
        {!locked && (
          <>
            <Button
              size="sm"
              variant={expanded ? "outline" : "ghost"}
              aria-label={`Open the commit graph of ${repo.name}`}
              title="Commit graph (all branches)"
              onClick={onOpenGraph}
            >
              <GitGraphIcon /> {expanded && "Commit graph"}
            </Button>
            <Button
              size="sm"
              variant={expanded ? "outline" : "ghost"}
              aria-label={`Open a terminal in ${repo.name}`}
              title="Terminal in the repo's folder"
              onClick={onOpenTerminal}
            >
              <TerminalIcon /> {expanded && "Terminal"}
            </Button>
          </>
        )}
        <ConfirmButton
          size="icon-sm"
          variant="ghost"
          aria-label={`Remove ${repo.name}`}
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
          <Trash2Icon />
        </ConfirmButton>
      </div>
    </CardHeader>
  );
}
