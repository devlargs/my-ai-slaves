import type { GitHistory, LocalBranch, PullMode, StashEntry } from "@my-ai-slaves/shared";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  GitBranchPlusIcon,
  Redo2Icon,
  Undo2Icon,
} from "lucide-react";
import { GithubMark } from "@/components/git-graph/components/github-mark";
import { PullModeMenu } from "@/components/git-graph/components/pull-mode-menu";
import { ToolButton } from "@/components/git-graph/components/tool-button";
import { openUrl } from "@/components/git-graph/open-url";
import { type GitAction, PULL_KEY, PULL_LABELS } from "@/components/git-graph/toolbar.types";
import { parsePullMode, popTitle, pushTitle, redoTitle, stashTitleFor, undoTitle } from "@/components/git-graph/toolbar.utils";
import { storageGet } from "@/lib/utils";

export type { GitAction } from "@/components/git-graph/toolbar.types";
export { PULL_KEY };

export const storedPullMode = (): PullMode => parsePullMode(storageGet(PULL_KEY));

export interface GitToolbarProps {
  history: GitHistory | null;
  /** The checked-out branch, what Push sends; null on a detached HEAD. */
  current: LocalBranch | null;
  /** The checkout has uncommitted changes (something to stash). */
  hasChanges: boolean;
  /** stash@{0}, what Pop brings back. */
  topStash: StashEntry | undefined;
  acting: GitAction | null;
  /** Something else holds the graph (a commit, the AI composing commits): every button is off. */
  locked?: boolean;
  pullMode: PullMode;
  onPullMode: (mode: PullMode) => void;
  onAction: (action: GitAction) => void;
  /** origin's owner/name when it is on GitHub; null hides the GitHub button. */
  githubSlug: string | null;
}

/** Undo, Redo, Pull (with its default mode), Push, Branch, Stash and Pop, like GitKraken's toolbar, then GitHub (opens the repo there). */
export function GitToolbar({ history, current, hasChanges, topStash, acting, locked = false, pullMode, onPullMode, onAction, githubSlug }: GitToolbarProps) {
  const off = locked || acting !== null || history === null;
  return (
    <div className="flex items-center gap-0.5">
      <ToolButton
        icon={<Undo2Icon />}
        label="Undo"
        title={undoTitle(history)}
        busy={acting === "undo"}
        disabled={off || !history?.undo}
        onClick={() => onAction("undo")}
      />
      <ToolButton
        icon={<Redo2Icon />}
        label="Redo"
        title={redoTitle(history)}
        busy={acting === "redo"}
        disabled={off || !history?.redo}
        onClick={() => onAction("redo")}
      />
      <div className="flex items-stretch">
        <ToolButton
          icon={<ArrowDownToLineIcon />}
          label={pullMode === "fetch" ? "Fetch" : "Pull"}
          title={PULL_LABELS[pullMode]}
          busy={acting === "pull"}
          disabled={off}
          onClick={() => onAction("pull")}
          className="min-w-9 rounded-r-none lg:min-w-11"
        />
        <PullModeMenu pullMode={pullMode} disabled={off} onPullMode={onPullMode} />
      </div>
      <ToolButton
        icon={<ArrowUpFromLineIcon />}
        label="Push"
        title={pushTitle(current)}
        busy={acting === "push"}
        disabled={off || !current}
        onClick={() => onAction("push")}
      />
      <ToolButton
        icon={<GitBranchPlusIcon />}
        label="Branch"
        title="Create a branch here and check it out"
        busy={acting === "branch"}
        disabled={off}
        onClick={() => onAction("branch")}
      />
      <ToolButton
        icon={<ArchiveIcon />}
        label="Stash"
        title={stashTitleFor(hasChanges)}
        busy={acting === "stash"}
        disabled={off || !hasChanges}
        onClick={() => onAction("stash")}
      />
      <ToolButton
        icon={<ArchiveRestoreIcon />}
        label="Pop"
        title={popTitle(topStash)}
        busy={acting === "pop"}
        disabled={off || !topStash}
        onClick={() => onAction("pop")}
      />
      {githubSlug && (
        <ToolButton
          icon={<GithubMark />}
          label="GitHub"
          title={`Open ${githubSlug} on GitHub`}
          onClick={() => openUrl(`https://github.com/${githubSlug}`)}
        />
      )}
    </div>
  );
}
