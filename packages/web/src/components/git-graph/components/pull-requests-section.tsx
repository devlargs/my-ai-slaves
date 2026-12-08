import type { PullRequestSummary, RepoGraph, RepoPullRequests } from "@my-ai-slaves/shared";
import { GitPullRequestIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { PullRow } from "@/components/git-graph/components/pull-row";
import { SectionHeader } from "@/components/git-graph/components/section-header";
import { openUrl } from "@/components/git-graph/open-url";
import { pullBranch } from "@/components/git-graph/view-state";

export interface PullRequestsSectionProps {
  graph: RepoGraph;
  open: boolean;
  onToggle: () => void;
  /** The filter is on (empty lists say "No match."). */
  filtering: boolean;
  pulls: RepoPullRequests | null;
  pullList: PullRequestSummary[];
  pullsLoading: boolean;
  selected: string | null;
  onRefreshPulls: () => void;
  onPick: (hash: string) => void;
  onCheckout: (ref: string) => void;
  onPullMenu: (e: MouseEvent, pr: PullRequestSummary) => void;
}

/** The sidebar's open GitHub pull requests, with a refresh button. */
export function PullRequestsSection({
  graph,
  open,
  onToggle,
  filtering,
  pulls,
  pullList,
  pullsLoading,
  selected,
  onRefreshPulls,
  onPick,
  onCheckout,
  onPullMenu,
}: PullRequestsSectionProps) {
  return (
    <>
      <SectionHeader
        open={open}
        onToggle={onToggle}
        icon={<GitPullRequestIcon className="size-3.5" />}
        label="Pull Requests"
        count={pullList.length}
        action={
          <button
            type="button"
            onClick={onRefreshPulls}
            disabled={pullsLoading}
            aria-label="Refresh pull requests"
            title="Refresh pull requests"
            className="mr-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-paper-2 hover:text-ink disabled:cursor-default"
          >
            {pullsLoading ? <Loader2Icon className="size-3 animate-spin" /> : <RefreshCwIcon className="size-3" />}
          </button>
        }
      />
      {open &&
        (pulls?.error ? (
          <p className="px-3 py-1 text-xs text-muted-foreground">{pulls.error}</p>
        ) : !pulls ? (
          <p className="px-3 py-1 text-xs text-muted-foreground">Loading…</p>
        ) : pullList.length === 0 ? (
          <p className="px-3 py-1 text-xs text-muted-foreground">{filtering ? "No match." : "No open pull requests."}</p>
        ) : (
          pullList.map((pr) => {
            const branch = pullBranch(graph, pr);
            return (
              <PullRow
                key={pr.number}
                pr={pr}
                branch={branch}
                selected={branch !== null && selected === branch.commit}
                onPick={() => (branch ? onPick(branch.commit) : openUrl(pr.url))}
                onMenu={(e) => onPullMenu(e, pr)}
                onCheckout={branch ? () => onCheckout(branch.ref) : undefined}
              />
            );
          })
        ))}
    </>
  );
}
