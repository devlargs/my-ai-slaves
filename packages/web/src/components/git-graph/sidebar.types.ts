import type { RemoteBranch } from "@my-ai-slaves/shared";
import type { TreeNode } from "@/components/git-graph/view-state";

export const REVIEW_LABEL: Record<string, string> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "changes requested",
  REVIEW_REQUIRED: "review required",
};

/** One remote's branches, as a folder tree. */
export interface RemoteGroup {
  name: string;
  tree: TreeNode<RemoteBranch>[];
}

/** A pull request's branch, when it's fetched. */
export interface PullBranchRef {
  ref: string;
  commit: string;
}
