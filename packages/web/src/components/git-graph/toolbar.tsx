import type { GitHistory, LocalBranch, PullMode, StashEntry } from "@my-ai-slaves/shared";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  ChevronDownIcon,
  GitBranchPlusIcon,
  Loader2Icon,
  Redo2Icon,
  Undo2Icon,
} from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn, storageGet } from "@/lib/utils";
import { openUrl } from "./sidebar";

export const PULL_KEY = "git-graph.pull-mode";
const PULL_LABELS: Record<PullMode, string> = {
  fetch: "Fetch All",
  "pull-ff": "Pull (fast-forward if possible)",
  "pull-ff-only": "Pull (fast-forward only)",
  "pull-rebase": "Pull (rebase)",
};
export const storedPullMode = (): PullMode => {
  const v = storageGet(PULL_KEY);
  return v && v in PULL_LABELS ? (v as PullMode) : "pull-ff";
};

/** GitHub's mark (lucide has no brand icons). */
function GithubMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-1.96c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export type GitAction = "undo" | "redo" | "pull" | "push" | "branch" | "stash" | "pop" | "ref";

function ToolButton({
  icon,
  label,
  title,
  busy,
  disabled,
  onClick,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  title: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-w-11 cursor-pointer flex-col items-center gap-0.5 rounded-md px-1.5 py-1 lg:min-w-14 lg:px-2 text-[11px] text-ink-2 hover:bg-paper-2 hover:text-ink",
        "disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-2 [&_svg]:size-4",
        className,
      )}
    >
      {busy ? <Loader2Icon className="animate-spin" /> : icon}
      {label}
    </button>
  );
}

/** Undo, Redo, Pull (with its default mode), Push, Branch, Stash and Pop, like GitKraken's toolbar, then GitHub (opens the repo there). */
export function GitToolbar({
  history,
  current,
  hasChanges,
  topStash,
  acting,
  pullMode,
  onPullMode,
  onAction,
  githubSlug,
}: {
  history: GitHistory | null;
  /** The checked-out branch, what Push sends; null on a detached HEAD. */
  current: LocalBranch | null;
  /** The checkout has uncommitted changes (something to stash). */
  hasChanges: boolean;
  /** stash@{0}, what Pop brings back. */
  topStash: StashEntry | undefined;
  acting: GitAction | null;
  pullMode: PullMode;
  onPullMode: (mode: PullMode) => void;
  onAction: (action: GitAction) => void;
  /** origin's owner/name when it is on GitHub; null hides the GitHub button. */
  githubSlug: string | null;
}) {
  const [menu, setMenu] = useState(false);
  const off = acting !== null || history === null;
  return (
    <div className="flex items-center gap-0.5">
      <ToolButton
        icon={<Undo2Icon />}
        label="Undo"
        title={history?.undo ? `Undo ${history.undo}` : "Nothing to undo"}
        busy={acting === "undo"}
        disabled={off || !history?.undo}
        onClick={() => onAction("undo")}
      />
      <ToolButton
        icon={<Redo2Icon />}
        label="Redo"
        title={history?.redo ? `Redo ${history.redo}` : "Nothing to redo"}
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
        <Popover open={menu} onOpenChange={setMenu}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="Choose what Pull does"
              disabled={off}
              className="flex w-4 cursor-pointer items-center justify-center rounded-r-md text-ink-2 hover:bg-paper-2 hover:text-ink disabled:cursor-default disabled:opacity-40"
            >
              <ChevronDownIcon className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-1.5">
            <p className="px-2 pt-1 pb-2 text-xs text-muted-foreground">
              Select a default pull/fetch operation to execute when clicking this button
            </p>
            <div role="radiogroup" aria-label="Pull operation" className="flex flex-col">
              {(Object.keys(PULL_LABELS) as PullMode[]).map((mode) => {
                const on = mode === pullMode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      onPullMode(mode);
                      setMenu(false);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-paper-2 hover:text-ink",
                      on && "bg-signal-soft text-ink hover:bg-signal-soft",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
                        on ? "border-signal" : "border-rule-strong",
                      )}
                    >
                      {on && <span className="size-1.5 rounded-full bg-signal" />}
                    </span>
                    {PULL_LABELS[mode]}
                  </button>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      </div>
      <ToolButton
        icon={<ArrowUpFromLineIcon />}
        label="Push"
        title={
          !current
            ? "No branch is checked out, nothing to push"
            : current.upstream
              ? `Push ${current.name} to ${current.upstream}`
              : `Push ${current.name} and set its upstream`
        }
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
        title={hasChanges ? "Stash every uncommitted change (untracked files too)" : "No changes to stash"}
        busy={acting === "stash"}
        disabled={off || !hasChanges}
        onClick={() => onAction("stash")}
      />
      <ToolButton
        icon={<ArchiveRestoreIcon />}
        label="Pop"
        title={topStash ? `Pop ${topStash.message}` : "No stashes to pop"}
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
