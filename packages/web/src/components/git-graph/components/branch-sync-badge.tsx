import type { LocalBranch } from "@my-ai-slaves/shared";
import { branchSyncLabel, branchSyncTitle, hasSync } from "@/components/git-graph/sidebar.utils";

export interface BranchSyncBadgeProps {
  branch: LocalBranch;
}

/** How far a local branch is ahead of / behind its upstream, or that the upstream is gone. */
export function BranchSyncBadge({ branch: b }: BranchSyncBadgeProps) {
  if (!hasSync(b)) return null;
  return (
    <span className="num shrink-0 text-[11px] font-medium" title={branchSyncTitle(b)}>
      {branchSyncLabel(b)}
    </span>
  );
}
